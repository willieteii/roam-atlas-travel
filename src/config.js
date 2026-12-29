// 雲端同步設定。兩個值都留空時，網站只使用瀏覽器本機儲存。
// 設定步驟請見 docs/cloud-setup.md。
//
// 這個檔案會公開在網站與 GitHub 上：
// - Project URL 與 publishable key（sb_publishable_ 開頭）本來就設計為可公開，資料由資料庫的 RLS 規則保護。
// - 絕對不要填入 secret key（sb_secret_ 開頭）、service_role key 或任何密碼。
export const SUPABASE_URL = '';
export const SUPABASE_PUBLISHABLE_KEY = '';
