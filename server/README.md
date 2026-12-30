# Server

Run these commands from the `server` directory.

```sh
npm ci
npm run server
```

Set `OPENAI_API_KEY` in the environment or in a local `.env` file. Set
`OPENAI_MODEL` to override the default model, `gpt-6-luna`. The server uses
port 5000 by default.

Run `npm test` to exercise the HTTP routes against a local provider fixture.
