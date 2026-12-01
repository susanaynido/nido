# Especificación de Seguridad Firestore — Nido

## 1. Invariantes de Datos
1. **Aislamiento total sin sesión**: Ningún documento de ninguna colección puede ser leído o escrito sin autenticación verificada (`request.auth != null && request.auth.token.email_verified == true`).
2. **Máximo 2 miembros por familia**: Una familia solo puede tener entre 1 y 2 UIDs en `memberUids`, y nadie fuera de `memberUids` puede leer ni escribir ningún dato de la familia o del bebé.
3. **Invitaciones no enumerables**: `/invites/{inviteCode}` bloquea `allow list: if false` y solo permite `get` conociendo el código exacto. Una vez `memberCount == 2`, nadie más puede unirse a esa familia.
4. **Privacidad de check-ins de Mamá**: Si `isPrivate == true` en `mamaCheckins`, solo `authorUid == request.auth.uid` puede leerlo o actualizarlo; la pareja recibe `PERMISSION_DENIED`.
5. **Inmutabilidad de autoría y fechas de creación**: `createdBy`, `authorUid` y `createdAt` son inmutables tras la creación, y `createdAt`/`updatedAt` deben coincidir con `request.time`.
6. **Prevención de campos fantasma y agotamiento de recursos**: Todos los documentos usan `keys().hasAll(...)` + `keys().hasOnly(...)` en creación, `affectedKeys().hasOnly(...)` en actualización, límites `.size()` en todas las cadenas y `isValidId()` en todos los IDs de documento.

## 2. "Dirty Dozen" Payloads (Pruebas de Rechazo Obligatorio)
1. Lectura anónima (`auth == null`) de `/families/fam1/events/ev1` → `PERMISSION_DENIED`.
2. Usuario verificado externo (no incluido en `memberUids`) intentando leer `/families/fam1` → `PERMISSION_DENIED`.
3. Tercer usuario intentando unirse a `/families/fam1` cuando `memberUids.size() == 2` → `PERMISSION_DENIED`.
4. `list` sobre `/invites` para enumerar códigos de invitación → `PERMISSION_DENIED`.
5. Escritura con campo fantasma (`isAdmin: true`) en `/users/{uid}` → `PERMISSION_DENIED`.
6. Suplantación de `authorUid` al crear un evento en `/families/fam1/events/ev1` → `PERMISSION_DENIED`.
7. Pareja intentando leer un `mamaCheckin` con `isPrivate: true` de la madre → `PERMISSION_DENIED`.
8. Actualización de `/families/fam1` intentando cambiar `createdBy` o `inviteCode` → `PERMISSION_DENIED`.
9. Inyección de cadena > 500 caracteres en `notes` de `CareEvent` → `PERMISSION_DENIED`.
10. ID de documento inválido (`../evil` o > 128 chars) en `/families/fam1/events/{eventId}` → `PERMISSION_DENIED`.
11. Timestamp manipulado (`createdAt` en el pasado distinto de `request.time`) al crear evento → `PERMISSION_DENIED`.
12. Cambio de `authorUid` o `createdAt` al actualizar un evento existente → `PERMISSION_DENIED`.
13. Lectura o creación de informe médico (`/families/fam1/medicalReports/{id}`) o de una página (`/pages/{pageId}`) por un usuario externo a `memberUids` → `PERMISSION_DENIED`.
14. Página de informe médico con `imageDataUrl` > 920000 bytes o `pageCount` > 20 → `PERMISSION_DENIED`.
15. Usuario externo a `memberUids` intentando leer, crear o borrar preguntas o visitas pediátricas (`/families/fam1/pediatricQuestions/{id}` o `/pediatricVisits/{id}`) → `PERMISSION_DENIED`.
16. Creación de pregunta pediátrica con texto > 400 caracteres o visita con `weightGrams` fuera de rango o campo fantasma → `PERMISSION_DENIED`.

