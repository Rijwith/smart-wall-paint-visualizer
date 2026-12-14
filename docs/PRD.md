# Product requirements — Smart Wall Paint Visualizer

**Project collaboration** — Unified Mentor  
**Reference product** — Behr Paint Visualizer  
**Phase** — Web application for manual room photo visualisation

## Problem and outcome

Paint cards and showrooms give customers limited insight into how colour will look under the lighting in their own room. The studio lets homeowners, interior designers, painters and retailers compare treatments on a real room photo before making a decision. Expected benefits include greater confidence, quicker consultations and lower repainting costs. Measuring actual cost or satisfaction improvements requires user evaluation.

## Core journey

| Page | User action | Acceptance criteria |
|---|---|---|
| Home | Explore shades or a sample room | Colour families and sample-room entry link to the editor. Prepared sample surfaces can be painted in one click. |
| Registration | Create an account | Valid name, email and password create a regular user. Duplicate emails are handled. |
| Sign-in | Start a session | Valid credentials create a revocable JWT session. Invalid or disabled accounts are rejected. |
| Upload | Select an owned room photo | JPG and PNG uploads require ownership confirmation. Invalid or oversized images get recoverable errors. |
| Visualizer | Select and paint walls | Polygon and brush select user-defined areas. Erase corrects coverage. Drag existing polygon corners to refine a selection. Change or remove selected areas, and undo or redo edits. |
| Visualizer | Compare paint trials | Solid colours, two-tone treatments and built-in patterns can be previewed with adjustable opacity and brightness. The original and painted views are available separately and side by side. |
| Saved designs | Save and revisit a trial | Projects remain editable on reopening. Save as new preserves separate trials from the same photo. PNG export contains the complete painted view. |
| Guide | Follow instructions and rate experience | Users can access instructions without an account. Signed-in users can submit a 1–5 rating. |
| Admin | Manage studio content and activity | Admins can edit shade and pattern entries, enable or disable users, review recent account and design activity, and update upload settings. |

Users can favourite paint shades and patterns. Catalog entries provide shade names, colour codes, brand, finish and category. Phase 1 patterns are procedural stripe, grid and arch textures. The finish setting controls the strength of the lighting effect. The Canvas render simulates colour, coverage, pattern and optional broad room lighting. Brush and polygon parts can be grouped by wall and recoloured together.

## Quality requirements

- Prioritise a usable layout on desktop and tablet. All navigation, form controls and paint settings have text or accessible names. Precise selection uses pointer input, including a touchscreen or stylus.
- Normalise and resize uploads to a maximum 1,800 pixels on either axis. Use Canvas for rendering and optimise repeated view comparisons without server round trips.
- Keep original images private to their owners. Require authenticated API access and explicit administrator authorisation. Validate uploads by decoded image format and enforce payload and megapixel limits.
- Serve the frontend and API over HTTPS in cloud environments. Use health checks, database backups, and hosting capacity suited to the availability target. No availability SLA is assumed for a single demonstration deployment.
- Explain colour variance from screen calibration, wall texture and room lighting. The tool provides a visual approximation for decision support.

## Metrics

The dashboard polls every 15 seconds while open and can refresh on demand.

| KPI | Measurement |
|---|---|
| Room uploads | Successfully processed photo records |
| Saved designs | Current saved project count |
| Average session duration | Mean elapsed time between login and the most recent authenticated interaction or visible-tab heartbeat |
| Satisfaction | Mean rating and rating count, with one current response per signed-in session |

## Boundaries and roadmap

Phase 1 assumes users have an internet connection, a modern browser, clear photos and enough control to outline their walls. Initial textures and input sizes are limited. Future phases could introduce AI wall detection, lighting simulations, additional textures, 3D and optional retailer integrations. Live AR/VR, native mobile apps and commerce are outside Phase 1.
