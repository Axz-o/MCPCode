"""Windows desktop control panel for MCP Code."""
from __future__ import annotations

import sys
import threading
import time
import urllib.request
import tomllib
import argparse
from pathlib import Path

import uvicorn
from PySide6.QtCore import QSettings, Qt, QTimer
from PySide6.QtWidgets import (QApplication, QCheckBox, QComboBox, QFileDialog, QFileSystemModel,
    QFormLayout, QGroupBox, QHBoxLayout, QLabel, QLineEdit, QListWidget, QMainWindow,
    QMessageBox, QPushButton, QSpinBox, QSplitter, QTabWidget, QTextEdit, QTreeView,
    QVBoxLayout, QWidget)

from mcp_code.server import create_server, token_file
from mcp_code.service import Service
from mcp_code.tasks import TaskRunner


STYLE = """
QWidget { background: #151a21; color: #dce5ef; font: 10pt 'Segoe UI'; }
QMainWindow, QTabWidget::pane { background: #151a21; }
QTabBar::tab { background: #202733; padding: 11px 22px; margin-right: 2px; border-radius: 6px; }
QTabBar::tab:selected { background: #29466b; color: white; }
QPushButton { background: #29466b; border: 1px solid #3a5d85; border-radius: 7px; padding: 8px 14px; }
QPushButton:hover { background: #35608e; }
QPushButton:disabled { background: #30343b; color: #89919b; }
QLineEdit, QSpinBox, QComboBox, QTextEdit, QListWidget, QTreeView { background: #1d242e; border: 1px solid #35404d; border-radius: 6px; padding: 5px; selection-background-color: #365b86; }
QGroupBox { border: 1px solid #35404d; border-radius: 8px; margin-top: 16px; padding: 15px; }
QGroupBox::title { subcontrol-origin: margin; left: 12px; padding: 0 5px; }
"""


def button(label, callback):
    value = QPushButton(label)
    value.clicked.connect(callback)
    return value


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("MCP Code 1.0")
        self.resize(1180, 760)
        self.service = Service()
        self.runner = TaskRunner(self.service)
        self.server = None
        self.server_thread = None
        self.guard = None
        self.settings = QSettings("MCP Code", "MCP Code")
        config_path = (Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).parent.parent) / "config.toml"
        try:
            self.config = tomllib.loads(config_path.read_text(encoding="utf-8")) if config_path.exists() else {}
        except (OSError, ValueError):
            self.config = {}
        self.tabs = QTabWidget()
        self.setCentralWidget(self.tabs)
        self._dashboard()
        self._projects()
        self._changes()
        self._tasks()
        self._settings()
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.refresh)
        self.timer.start(2000)
        self.refresh()

    def error(self, exc):
        QMessageBox.warning(self, "MCP Code", str(exc))

    def selected_project(self):
        data = self.project_list.currentItem()
        if not data:
            raise ValueError("Wybierz projekt")
        return int(data.data(Qt.UserRole))

    def _dashboard(self):
        page = QWidget(); layout = QVBoxLayout(page)
        status = QGroupBox("Serwer MCP"); box = QVBoxLayout(status)
        self.server_status = QLabel("Zatrzymany")
        self.server_url = QLabel("http://127.0.0.1:8765/mcp")
        self.connection_status = QLabel("Brak połączenia")
        actions = QHBoxLayout()
        actions.addWidget(button("Uruchom MCP", self.start_server))
        actions.addWidget(button("Zatrzymaj MCP", self.stop_server))
        box.addWidget(self.server_status); box.addWidget(self.server_url); box.addWidget(self.connection_status); box.addLayout(actions)
        layout.addWidget(status)
        self.active_label = QLabel("Aktywny projekt: brak")
        layout.addWidget(self.active_label)
        layout.addWidget(QLabel("Ostatnie operacje"))
        self.events_view = QListWidget(); layout.addWidget(self.events_view)
        self.tabs.addTab(page, "Dashboard")

    def _projects(self):
        page = QWidget(); layout = QVBoxLayout(page)
        toolbar = QHBoxLayout()
        toolbar.addWidget(button("Dodaj katalog", self.add_project))
        toolbar.addWidget(button("Usuń z listy", self.remove_project))
        toolbar.addWidget(button("Ustaw aktywny", self.activate_project))
        layout.addLayout(toolbar)
        split = QSplitter()
        self.project_list = QListWidget(); self.project_list.currentItemChanged.connect(self.show_project)
        split.addWidget(self.project_list)
        self.file_model = QFileSystemModel(); self.file_model.setReadOnly(True)
        self.tree = QTreeView(); self.tree.setModel(self.file_model)
        split.addWidget(self.tree); split.setStretchFactor(1, 3)
        layout.addWidget(split)
        self.tabs.addTab(page, "Projects")

    def _changes(self):
        page = QWidget(); layout = QVBoxLayout(page)
        row = QHBoxLayout(); row.addWidget(button("Zatwierdź", self.approve_change)); row.addWidget(button("Odrzuć", self.reject_change)); row.addWidget(button("Cofnij zatwierdzoną", self.rollback_change)); layout.addLayout(row)
        split = QSplitter()
        self.change_list = QListWidget(); self.change_list.currentItemChanged.connect(self.show_change)
        self.diff_view = QTextEdit(); self.diff_view.setReadOnly(True)
        split.addWidget(self.change_list); split.addWidget(self.diff_view); split.setStretchFactor(1, 3)
        layout.addWidget(split)
        self.tabs.addTab(page, "Changes")

    def _tasks(self):
        page = QWidget(); layout = QVBoxLayout(page)
        row = QHBoxLayout(); row.addWidget(button("Uruchom zatwierdzone zadanie", self.approve_task)); row.addWidget(button("Odrzuć", self.reject_task)); row.addWidget(button("Anuluj", self.cancel_task)); layout.addLayout(row)
        split = QSplitter()
        self.task_list = QListWidget(); self.task_list.currentItemChanged.connect(self.show_task)
        self.task_output = QTextEdit(); self.task_output.setReadOnly(True)
        split.addWidget(self.task_list); split.addWidget(self.task_output); split.setStretchFactor(1, 3)
        layout.addWidget(split)
        self.tabs.addTab(page, "Tasks")

    def _settings(self):
        page = QWidget(); layout = QVBoxLayout(page)
        server = QGroupBox("Serwer lokalny"); form = QFormLayout(server)
        self.port = QSpinBox(); self.port.setRange(1024, 65535); self.port.setValue(int(self.settings.value("port", self.config.get("server", {}).get("port", 8765))))
        self.port.valueChanged.connect(lambda value: self.settings.setValue("port", value))
        form.addRow("Port (127.0.0.1)", self.port)
        form.addRow("Sekret HTTP", QLabel(str(token_file())))
        layout.addWidget(server)
        perms = QGroupBox("Uprawnienia wybranego projektu"); form2 = QVBoxLayout(perms)
        self.perm_checks = {}
        for key, label in (("can_read", "Odczyt"), ("can_edit", "Edycja"), ("can_delete", "Usuwanie"), ("can_build", "Kompilacja i testy")):
            check = QCheckBox(label); check.toggled.connect(lambda value, k=key: self.set_permission(k, value))
            self.perm_checks[key] = check; form2.addWidget(check)
        layout.addWidget(perms)
        tunnel = QGroupBox("Połączenie z ChatGPT"); form3 = QVBoxLayout(tunnel)
        form3.addWidget(QLabel("Preferowany transport: OpenAI Secure MCP Tunnel. Podłącz adres lokalny /mcp,\na sekret przekaż jako nagłówek Authorization z pliku wskazanego wyżej.\nInstrukcja krok po kroku: README.md"))
        layout.addWidget(tunnel); layout.addStretch()
        self.tabs.addTab(page, "Settings")

    def refresh(self):
        try:
            current = self.project_list.currentItem().data(Qt.UserRole) if self.project_list.currentItem() else None
            projects = self.service.list_projects()
            self.project_list.blockSignals(True); self.project_list.clear()
            for project in projects:
                from PySide6.QtWidgets import QListWidgetItem
                item = QListWidgetItem(f"{project['name']}  ·  {project['root']}")
                item.setData(Qt.UserRole, project["id"]); self.project_list.addItem(item)
                if project["id"] == current or (current is None and project["active"]):
                    self.project_list.setCurrentItem(item)
            self.project_list.blockSignals(False)
            if self.project_list.currentItem():
                self.show_project()
            self.active_label.setText("Aktywny projekt: " + next((p["name"] for p in projects if p["active"]), "brak"))
            self.events_view.clear()
            for event in self.service.store.events():
                self.events_view.addItem(f"{event['created_at']}  {event['kind']}  {event['detail']}")
            self._refresh_changes(); self._refresh_tasks()
            if self.server and self.server_thread and self.server_thread.is_alive():
                self.server_status.setText("Uruchomiony")
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{self.port.value()}/healthz", timeout=0.3) as response:
                        self.connection_status.setText("Dostępny lokalnie" if response.status == 200 else "Niedostępny")
                        if self.guard and self.guard.last_seen and time.monotonic() - self.guard.last_seen < 60:
                            self.connection_status.setText("Klient MCP połączony w ostatniej minucie")
                except Exception:
                    self.connection_status.setText("Uruchamianie…")
            else:
                self.server_status.setText("Zatrzymany")
                self.connection_status.setText("Brak połączenia")
        except Exception as exc:
            self.statusBar().showMessage(str(exc), 5000)

    def _refresh_changes(self):
        selected = self.change_list.currentItem().data(Qt.UserRole) if self.change_list.currentItem() else None
        self.change_list.blockSignals(True); self.change_list.clear()
        from PySide6.QtWidgets import QListWidgetItem
        for change in self.service.store.changes():
            item = QListWidgetItem(f"#{change['id']} · {change['status']} · {change['kind']} · {change['path']}")
            item.setData(Qt.UserRole, change["id"]); self.change_list.addItem(item)
            if change["id"] == selected: self.change_list.setCurrentItem(item)
        self.change_list.blockSignals(False)

    def _refresh_tasks(self):
        selected = self.task_list.currentItem().data(Qt.UserRole) if self.task_list.currentItem() else None
        self.task_list.blockSignals(True); self.task_list.clear()
        from PySide6.QtWidgets import QListWidgetItem
        for task in self.service.store.tasks():
            item = QListWidgetItem(f"#{task['id']} · {task['status']} · {task['task_key']}")
            item.setData(Qt.UserRole, task["id"]); self.task_list.addItem(item)
            if task["id"] == selected: self.task_list.setCurrentItem(item)
        self.task_list.blockSignals(False)
        if selected: self.show_task()

    def show_project(self, *_):
        try:
            project = self.service.store.project(self.selected_project())
            index = self.file_model.setRootPath(project["root"]); self.tree.setRootIndex(index)
            for key, check in self.perm_checks.items():
                check.blockSignals(True); check.setChecked(bool(project[key])); check.blockSignals(False)
        except (ValueError, KeyError): pass

    def show_change(self, *_):
        item = self.change_list.currentItem()
        self.diff_view.setPlainText(self.service.diff(int(item.data(Qt.UserRole))) if item else "")

    def show_task(self, *_):
        item = self.task_list.currentItem()
        self.task_output.setPlainText(self.service.store.task(int(item.data(Qt.UserRole)))["output"] if item else "")

    def add_project(self):
        folder = QFileDialog.getExistingDirectory(self, "Wybierz projekt")
        if folder:
            try: self.service.add_project(folder); self.refresh()
            except Exception as exc: self.error(exc)

    def remove_project(self):
        try:
            project = self.selected_project()
            if QMessageBox.question(self, "Usuń z listy", "Usunąć projekt z listy? Pliki pozostaną na dysku.") == QMessageBox.Yes:
                self.service.remove_project(project); self.refresh()
        except Exception as exc: self.error(exc)

    def activate_project(self):
        try: self.service.store.set_active(self.selected_project()); self.refresh()
        except Exception as exc: self.error(exc)

    def set_permission(self, key, value):
        try: self.service.store.permissions(self.selected_project(), **{key: value})
        except Exception as exc: self.error(exc)

    def _change_id(self):
        item = self.change_list.currentItem()
        if not item: raise ValueError("Wybierz zmianę")
        return int(item.data(Qt.UserRole))

    def approve_change(self):
        try: self.service.approve(self._change_id()); self.refresh()
        except Exception as exc: self.error(exc)

    def reject_change(self):
        try: self.service.reject(self._change_id()); self.refresh()
        except Exception as exc: self.error(exc)

    def rollback_change(self):
        try:
            if QMessageBox.question(self, "Cofnij zmianę", "Cofnąć tę zatwierdzoną zmianę?") == QMessageBox.Yes:
                self.service.rollback(self._change_id()); self.refresh()
        except Exception as exc: self.error(exc)

    def _task_id(self):
        item = self.task_list.currentItem()
        if not item: raise ValueError("Wybierz zadanie")
        return int(item.data(Qt.UserRole))

    def approve_task(self):
        try:
            row = self.service.store.task(self._task_id())
            root = Path(self.service.store.project(row["project_id"])["root"])
            command = next((t["command"] for t in self.runner.list_tasks(row["project_id"]) if t["key"] == row["task_key"]), [])
            if QMessageBox.question(self, "Uruchom kod projektu", f"Uruchomić zadanie w {root}?\n\n{' '.join(command)}\n\nKod projektu może wykonywać własne skrypty.") == QMessageBox.Yes:
                self.runner.approve(row["id"]); self.refresh()
        except Exception as exc: self.error(exc)

    def reject_task(self):
        try: self.runner.reject(self._task_id()); self.refresh()
        except Exception as exc: self.error(exc)

    def cancel_task(self):
        try: self.runner.cancel(self._task_id()); self.refresh()
        except Exception as exc: self.error(exc)

    def start_server(self):
        if self.server_thread and self.server_thread.is_alive(): return
        try:
            port = self.port.value()
            _, app, _ = create_server(self.service, port=port)
            self.guard = app
            self.server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", access_log=False, use_colors=False))
            self.server_thread = threading.Thread(target=self.server.run, daemon=True)
            self.server_thread.start()
            self.server_url.setText(f"http://127.0.0.1:{port}/mcp")
            self.refresh()
        except Exception as exc: self.error(exc)

    def stop_server(self):
        if self.server: self.server.should_exit = True

    def closeEvent(self, event):
        self.stop_server()
        if self.server_thread: self.server_thread.join(timeout=3)
        super().closeEvent(event)


def main():
    parser = argparse.ArgumentParser(description="MCP Code desktop app or local MCP server")
    parser.add_argument("--server", action="store_true", help="run only the loopback MCP server")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.server:
        _, server_app, _ = create_server(port=args.port)
        uvicorn.run(server_app, host="127.0.0.1", port=args.port, log_level="warning", access_log=False, use_colors=False)
        return 0
    app = QApplication(sys.argv); app.setStyleSheet(STYLE)
    window = Window(); window.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
