# 留一則話：匿名留言板

一個不需要註冊或登入的留言板雛形。訪客可以匿名留下 1–500 字的內容，所有連到同一台伺服器的訪客都能看到留言。頁面每 15 秒自動更新，最新留言在前。

## 啟動

需要 Node.js 18 以上，不需安裝額外套件。

```powershell
cd D:\project\message-board
npm start
```

開啟 <http://127.0.0.1:3000>。

若要讓同一個區域網路的人連線，可設定 `HOST=0.0.0.0` 後啟動，並讓對方開啟這台電腦的區網 IP 與 3000 埠。Windows PowerShell 範例：

```powershell
$env:HOST = '0.0.0.0'
npm start
```

留言預設存在 `data/messages.json`，首次送出時自動建立。這是單機雛形，適合小規模試用；正式公開使用前仍建議加入防洗版措施。

## 管理留言

在啟動服務前設定至少 12 字元的管理密碼。PowerShell 範例：

```powershell
$env:ADMIN_PASSWORD = '請換成你自己的長密碼'
npm start
```

開啟網站的 `/admin` 路徑登入。管理頁會列出所有留言，可以逐則刪除；刪除會同步更新資料檔，無法復原。管理員登入狀態保留 12 小時，服務重新啟動後需重新登入。

在 Railway 上，請到留言板服務的 **Variables** 新增 `ADMIN_PASSWORD`，值設為你自己選的長密碼，然後部署變更。不要把密碼寫進程式碼或提交到 GitHub。公開網址後面加上 `/admin` 就是管理頁，例如 `https://你的網址.up.railway.app/admin`。
