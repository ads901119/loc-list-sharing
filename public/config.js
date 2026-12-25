// 雲端功能設定。保持 null 時，網站是純靜態的：紀錄和清單只存在使用者自己的瀏覽器。
// 要開啟 Google 登入、跨裝置同步和公開分享清單，貼上 Firebase 主控台給你的網頁應用程式設定（見 README）。
// 這些值本來就會公開在網頁裡，不是密碼；存取權限由 firestore.rules 控制。
window.FIREBASE_CONFIG = null;
/* 例：
window.FIREBASE_CONFIG = {
  apiKey: '...',
  authDomain: 'your-project.firebaseapp.com',
  projectId: 'your-project',
  appId: '...',
};
*/
