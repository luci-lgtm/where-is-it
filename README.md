# Where is it

Find anything in the house. A phone-first web app that knows where things are kept, how many are
left and when food expires.

- **Search** that forgives typos and shows the exact place: floor, room, cupboard, drawer.
- **House map** that lights up and zooms to the place.
- **Stock and shopping list**: what runs low is added to the list by itself.
- **Notifications** for food about to expire and things running low.
- **AI input**: tap the microphone or write "I put two litres of milk in the fridge, it expires on the 10th",
  in English or Romanian. Nothing is saved until you confirm it.
- **Claude**, if you connect it: ask it where things are, or tell it what changed.
- **History** of who changed what, with undo.

## How it works

| Part | Where it runs |
| --- | --- |
| Interface (React) | GitHub Pages. It contains no household data |
| Server (Node, Fastify) and database (SQLite) | Your own computer, in Docker |
| Language model (Qwen3 in Ollama) | Your own computer, on the graphics card, without internet access |
| Public address | Tailscale Funnel, straight to the server |

People sign in with Google, and only addresses on the access list get in. Everything except AI input
works without the language model.

## Start it

You need Docker with Compose, a Google OAuth web client and a Tailscale account with Funnel. An
NVIDIA graphics card with 8 GB is needed for the default model.

```bash
cp .env.example .env                  # then fill it in; the file explains each value
docker compose run --rm models        # downloads the language model, once
docker compose up -d                  # server, model and public address
```

For your own copy of the interface, turn on GitHub Pages with GitHub Actions as its source and set
the repository variable `API_URL` to the server's public address. Each push to `main` publishes it.

To work on the interface locally, run `docker compose --profile dev up app` and open
http://localhost:5173.

The Google redirect addresses and a list of things to check are in the
[quickstart](specs/001-household-inventory/quickstart.md).

## Furniture on the map

The two floor plans are files in `house-plans/`. You draw cabinets, shelves and other furniture on
them in a page that runs on your computer only, then update the app's map from the drawing. Both
steps need the server to have been started once.

```bash
docker compose up layout                   # draw at http://localhost:5174, save, stop with Ctrl+C
docker compose run --rm map                # lists what would change in the app, and a code
docker compose run --rm map apply CODE     # applies exactly that list
```

Before your first update, copy the database (see below) **and** the `house-plans/` folder.

- An update is one entry in the history and can be undone. It never deletes a place or moves items
  out of one: furniture removed from the drawing only leaves the map.
- Renames and moves made in the app are copied into the drawing. If both changed the same thing, the
  update waits until you choose in the layout page.
- After an undo, the app counts as newer: **furniture that the undone update added is also taken out
  of the drawing** at the next save or update.

**Privacy:** if you ask an AI agent to update the map, the room and furniture names in the list reach
its provider. Run the commands yourself to keep them on your computer. The drawings are never in git
or in the published interface.

## Connect Claude

Each person can connect their own Claude account. The app works the same without it.

1. In the app, open Settings and copy the address under "Claude".
2. In Claude on the web, add a custom connector with that address and press Connect.
3. Sign in with the Google account you use for the app, read the page and press Allow.

It then also works in Claude on the phone and desktop. For Claude Code, run
`claude mcp add --transport http where-is-it <address>`, then `/mcp` inside it to sign in.

- Claude can read items, places, stock, dates and the shopping list. It can change stock, items and the
  shopping list, but not places, people or settings.
- It shows each change and is told to ask before saving. The app cannot check that it did. Changes are marked
  "Claude" in the history and can be undone.
- **Privacy:** what Claude reads here, and what you write to it, leaves the house and is processed by
  Anthropic. The app's own AI input stays on your computer.
- To end it, press Disconnect in Settings. Removing someone from the access list ends theirs too.

## Your data

- Everything is in one SQLite database in the Docker volume `where-is-it_db`. **There are no automatic
  backups**, and `docker compose down -v` deletes it. To copy it into the current folder:

  ```bash
  docker compose stop server
  docker compose cp server:/data/where-is-it.db .
  docker compose start server
  ```

- Secrets stay in `.env` and floor plans in `house-plans/`. Git ignores both, so keep your own copy
  of the floor plans.
- Dictation uses the browser's speech recognition, or the phone keyboard's voice typing. Either may
  send the sound to its maker. The app and your server never receive it; the text goes only to your
  server.
- Notifications pass through the browser maker's push service, encrypted.

## Tests

```bash
docker compose --profile test run --rm --build test    # types, rules, API and security
docker compose --profile test run --rm --build e2e     # phone-size browser, contrast, labels and tap sizes
```

## More

The [specification](specs/001-household-inventory/spec.md), [plan](specs/001-household-inventory/plan.md)
and [principles](.specify/memory/constitution.md) explain what it does and why.
