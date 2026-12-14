# REST API

Base path is `/api`. Pass `Authorization: Bearer <token>` to authenticated endpoints. JSON errors use `{"error":"message"}`. Typical failures return 400 for validation, 401 for unauthenticated requests, 403 for insufficient role, 404 for missing resources, 409 for duplicate accounts, 413 for oversize payloads, 415 for unsupported media and 429 for rate limits.

| Method and path | Access | Request or response |
|---|---|---|
| GET /health | Public | MongoDB connectivity and service status |
| GET /catalog | Public | `{colors, patterns, settings}` |
| POST /auth/register | Public | `{name,email,password}` → `{user,token}` |
| POST /auth/login | Public | `{email,password}` → `{user,token}` |
| GET /me | User | `{user}` |
| POST /heartbeat | User | Updates session activity |
| POST /logout | User | Revokes the current JWT session |
| PUT /favorites/:type/:id | User | `{favorite:true}` or `{favorite:false}`; type is colors or patterns |
| POST /photos | User | Raw JPEG/PNG bytes, matching Content-Type, header `X-Image-Ownership: confirmed`; returns `{id}` |
| GET /photos/:id | Owner | Normalised JPEG bytes |
| GET /projects | User | Up to 200 recent design summaries for the caller |
| GET /projects/:id | Owner | Full project with regions |
| POST /projects | User | `{name,photoId,regions}` → `{_id}` |
| PUT /projects/:id | Owner | `{name,photoId,regions}` → `{_id}` |
| DELETE /projects/:id | Owner | Deletes a single saved trial |
| POST /feedback | User | `{rating:1..5}`, upserts by session |
| GET /admin/dashboard | Admin | KPI totals and recent account and project metadata |
| PATCH /admin/users/:id | Admin | `{disabled:true}` or `{disabled:false}` for a regular user |
| POST /admin/catalog/:type | Admin | Adds a colour or pattern |
| PUT /admin/catalog/:type/:id | Admin | Updates a colour or pattern |
| DELETE /admin/catalog/:type/:id | Admin | Removes a catalog item |
| PUT /admin/settings | Admin | `{maxUploadMB,previewNotice}` |

A colour request contains `name, hex, brand, finish, category`. A pattern request contains `name, style, scale, description`. Region JSON example:

```json
{
  "mode": "polygon",
  "points": [[0.1, 0.2], [0.6, 0.2], [0.6, 0.8], [0.1, 0.8]],
  "size": 0.04,
  "color": "#9CA78D",
  "secondary": "#DCCDBA",
  "opacity": 0.72,
  "style": "dual",
  "scale": 48,
  "finish": "Matte",
  "colorId": "shade-5"
}
```

A project region can include a wall group identifier (`wall`), a lighting toggle (`lighting`), or a brightness adjustment (`brightness` from -0.4 to 0.4). Omitting these fields is supported for existing projects.
