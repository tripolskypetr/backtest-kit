# December 2026 · Replaying late news

A headline published at 19:47 UTC reaches the recorder at 20:55:52.
A backtest using only the publication time could open at 19:48.
With both clocks, the first eligible one-minute bar is 20:56.

## Run offline

From `example/`, install the existing dependencies once with `npm ci`.
Then use Node.js 22 or later. These commands need no API key or exchange connection.

```sh
cd content/dec_2026.replay
node replay.mjs BTCUSDT
node replay.mjs ETHUSDT
node --test replay.test.mjs
```

The example calls the library directly. Both the candles and observations are synthetic.
It requests one five-minute long position when at least one new story becomes visible.
The fixed direction and flat candles make the timing easy to check. Performance numbers would be meaningless here.

| Observation on December 18 (UTC) | First eligible bar |
| --- | --- |
| BTC receives story s1 at 20:55:52 | 20:56 |
| ETH receives s1 at exactly 20:57 | 20:58 |
| BTC sees another article on s1 at 21:03 | No new entry |

Both timestamps must be strictly earlier than the bar. The first observation of each article wins.
Story IDs group different articles on the same event within each market.
Multiple new stories in a minute share one entry opportunity. An opportunity that passes while a position is open expires.

## Optional local capture

Set `ALPHAI_API_KEY` in your shell using your own [AlphAI API key](https://alphai.io/developers).
Run the recorder from this directory. Each invocation requests one page of up to 20 articles for one symbol.

```sh
node record.mjs BTCUSDT
node replay.mjs BTCUSDT observations.jsonl
```

The recorder maps BTCUSDT to BTC-USD and ETHUSDT to ETH-USD.
It appends IDs, market, publication time and local receipt time to the ignored file `observations.jsonl`.
Receipt is stamped after reading the response. HTTP failures stop the recorder without appending a page.

The first page can contain old articles. They all become visible together on first capture.
Repeat the capture over time to build a short sample. It can miss stories between polls.
Downloading an archive today cannot reconstruct what a client actually saw last week.
