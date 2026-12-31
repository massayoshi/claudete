// Bundle of the front end's data layer, used by server/test/frontend.test.ts to check
// that what the screens do really reaches PostgreSQL. Build: npm run build:fe-test
export { detectBackend, api } from "../src/lib/api"
export { login, logout, register, changePassword, useSession } from "../src/lib/auth"
export { enterRemoteMode, getDB, updateDB, upsert, remove, uuid, uid, isRemote } from "../src/lib/db"
export { flushSync, refreshAgenda } from "../src/lib/sync"
export { pixPayload } from "../src/lib/pix"
