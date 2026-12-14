# MongoDB schema

Express validates incoming fields with Zod and the MongoDB driver persists BSON documents. Collection names and relevant fields follow.

| Collection | Fields and relationships | Indexes |
|---|---|---|
| users | _id, name, email, password (salt and scrypt hash), role, disabled, createdAt, favourites as catalog references | Unique email |
| photos | _id, owner → users, image (JPEG Binary), createdAt | owner |
| projects | _id, owner → users, name, photoId → photos, regions, createdAt, updatedAt | owner + updatedAt |
| colors | _id, id, name, hex, brand, finish, category | Unique id |
| patterns | _id, id, name, style, scale, description | Unique id |
| sessions | _id, owner → users, startedAt, lastSeenAt, endedAt (optional) | owner + startedAt |
| feedback | _id (session ID), owner, rating, updatedAt | _id |
| settings | _id, maxUploadMB, previewNotice; separate seed markers | _id |

Each ordered project region stores its drawing mode, normalised points [x,y], brush width relative to image width, colour, secondary colour, opacity, style, pattern scale and optional wall group, lighting preference, brightness adjustment, catalog IDs and finish. Parts with the same wall group share paint settings. Saved regions retain actual paint values so a project renders independently of later palette edits. Photo references are shared by different design trials. Deleting a design leaves the photo record available to other trials and preserves the upload KPI. Normalised JPEGs are stored separately from project data and delivered only via owner-authorised API. Sessions stay in the database for analytics after expiration or logout.
