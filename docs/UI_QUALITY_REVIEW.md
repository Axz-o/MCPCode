# UI quality review — project rows and Activity

Reviewed in the running Windows Tauri app on 13 November 2026, using the actual WebView2 surface in light and dark themes. Screenshots show current local project and event data. No event content was changed.

## Findings and corrections

- The Home project hover previously ended at the main button, before the arrow and context menu. Hover, selection, and keyboard focus now apply to the common row surface. The Projects screen row also places the menu trigger inside the same bounded surface.
- The Activity connector was sized only to the summary row, so it stopped beside expanded details. It now spans the full entry. Icon, status, timestamp, and disclosure columns are aligned in one grid. Details expand with a height/opacity transition and respect reduced motion.
- At the 980×680 native window minimum, Activity uses its own width to hide the timestamp and lay out details in two columns. The expanded content did not clip or create horizontal overflow in the Tauri WebView.
- The project context menu opened through an actual pointer interaction without selecting the project. Escape closed it and returned focus to its trigger.

## Screenshots

| State | Dark | Light |
| --- | --- | --- |
| Home project menu hover | [dark](ui-review-project-hover-dark.png) | [light](ui-review-project-hover-light.png) |
| Activity expanded | [dark](ui-review-activity-expanded-dark.png) | [light](ui-review-activity-expanded-light.png) |
| Activity expanded, 980×680 window | [dark](ui-review-activity-small-dark.png) | [light](ui-review-activity-small-light.png) |
| Projects row menu hover | — | [light](ui-review-projects-hover-light.png) |

The screenshots are visual evidence, not automated cross-platform coverage. macOS WKWebView was not available in this Windows session.
