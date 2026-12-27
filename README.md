# market-screener

終端版市場篩選器，只用公開 API（Binance 合約、Upbit、Bithumb），不需要 key、不花錢。

| 指令 | 作用 |
|---|---|
| `ms status` | 一次輸出全部（聊天即時查詢用，`--json` 給程式讀） |
| `ms scan` | 放量盤整：近 4h 成交額 ÷ 前 20h 均額 ≥ 1.6，窗口漲跌 ±2%，振幅 ≤ 4%。**放量只代表波動，不代表方向**，所以不再稱「蓄勢」。`--minRange=N` 可另加「窗口振幅 ≥ N%」條件。四類信號都會記錄：flat／whipsaw／up／down |
| `ms tf` | 代幣化股票/商品永續成交額排行＋資金費率 |
| `ms kr` | 韓所（Upbit/Bithumb）快照：新上、下架、成交額放量 |
| `ms collect` | 排程用：scan + kr + 補算信號後續報酬，輸出一行 JSON |
| `ms backtest` | 各類信號後續 4/12/24h：平均波動、上漲占比、平均報酬、扣除 BTC 後報酬 |
| `ms watch` | 終端即時儀表板 |

資料庫：`D:\WORKSPACE\Data\market-screener\screener.db`（可用環境變數 `MS_DB` 覆蓋）。

## 重要限制
- **「新上」是真實偵測**：第一次執行只建立基準，之後名單的差異才算新上。需要定期執行 `ms collect`（或 `ms kr`）才有歷史；沒有排程就只在你手動/我被問到時才有快照。
- 韓所放量需要至少 6 筆快照才開始判斷（對比 7 日中位數）。
- 回測改看波動幅度、方向分布、扣除 BTC 的超額報酬；樣本少時只是記錄，不是結論。
- 回傳為快照式輪詢，不是 WebSocket；API 失敗的來源會被跳過並標示，不會當成下架。
- 與 DSH/ABH/SSTR 完全獨立，不讀寫它們的資料。

需要 Node ≥ 24（使用內建 node:sqlite），零相依套件。
