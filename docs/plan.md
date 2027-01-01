# Where is it: app plan

1 Jan 2027 · @Luci

An app, used mostly from a phone, that records everything in the house. You search for an item and find out exactly where it is: "the stapler is in the kitchen, in the cupboard, in the second drawer". It also tracks food stock, the shopping list and expiry dates.

Anything marked "proposal" has not been discussed yet and may change.

The app interface, code and documents are all in English.

## What goes into the first version

### Places and items

- Places are nested inside each other: level, room, piece of furniture, drawer or shelf.
- The house has two floors and a small outdoor cabin used for storage.
- Any item in the house can be added, edited or deleted. It has a name, a place, a quantity and tags.
- You add tags manually. When you add an item, the AI model also suggests suitable tags, for example "dairy" and "perishable" for milk. Only the ones you confirm, with one tap, are saved.
- Food items can also have an expiry date and a minimum stock.
- Quantities can be changed quickly, without opening a form.
- You can move several items at once from place A to place B.

### Search

- The search bar is always within reach, and a result takes you straight to the item's place.
- Search tolerates typos, missing diacritics and incomplete words: "stap" finds "stapler".
- It uses an existing small search engine with a light footprint. No AI and no local model.
- Tags filter the list, for example to show only food.

### House map

- Each level has its own floor plan, with the cupboards, pantry and other storage places marked. The cabin appears separately.
- When you search for an item, its place lights up on the map.
- The plans of the two floors will come later. Until then, rooms are drawn as simple rectangles (proposal).

### Stock and shopping

- You set a minimum stock for important products, for example two bags of pasta or 2 litres of milk.
- When stock drops below the minimum, the product goes onto the shopping list by itself and you get a notification.
- You can also add products to the list manually.
- When you come back from shopping, you tick off what you bought and the stock increases automatically.

### Notifications

- A product is about to expire or has expired.
- A product dropped below its minimum and was put on the shopping list.

### Multiple users

- Everyone signs in with their own Google account, if their address is on the access list.
- Everyone sees everything and can do anything.
- Changes appear in real time for the others.
- The history shows who made a change, what they changed and when. It also shows changes made through the assistant.

### Adding by voice or text

- The web app, opened on a phone or laptop, accepts written or spoken instructions: "I put two litres of milk in the fridge, it expires on the 10th".
- The instruction reaches the laptop through the tunnel. There, an AI model turns it into an action, and the local MCP server runs it against the database.
- The app shows what it understood, and you confirm before it saves (proposal).
- It does not depend on Claude. The AI model is chosen in settings and can be replaced at any time.
- Without any AI model, the rest of the app works normally: search, manual adding and tagging, stock, shopping, notifications.
- The same MCP server can also be used by a compatible external assistant, through the tunnel and with login (proposal).

## How it is used

1. You open the app on your phone and sign in with Google.
2. You type "stapler" in the search bar.
3. You see "Floor 1, Kitchen, Cupboard, Drawer 2", with the place lit up on the map.
4. You use the last of the milk and tap minus. Milk appears on the shopping list and you get the notification.
5. Back from the shop, you tick off the milk and the stock is restored.

## App pages (proposal)

Four pages in the bottom bar, with a large add button in the middle. Administration lives in the regular pages, not in a separate panel.

| Page | What you see | What you can do |
| --- | --- | --- |
| Home | Search, the map with a level selector, what expires soon | Search, tap a room, open a place |
| Items | All items, with tag filters | Change quantities, edit, select and move |
| Shopping | What needs buying and what you have ticked off | Add, change the quantity, tick off |
| History | Who, what and when | Filter by person or item |
| A place's page | The full path, the map, the shelves and the items | Add here, move the contents, rename |
| Settings, from the profile picture | Notifications and the people with access | Turn on alerts, manage access and places |

## Design (proposal)

Easy to use with one hand, but with personality: the house map is the main visual element.

- **Phone first.** Important buttons sit at the bottom, within thumb reach. On a laptop, the same pages are laid out in two columns.
- **Two taps at most** for frequent actions: changing a quantity, ticking off, adding.
- **Short forms.** They open from the bottom, over the page. Name, place and quantity are visible; the rest sits under "More".
- **Colour.** Clean white background, cobalt blue like enamelware for navigation and the map, orange only for what needs attention. There is also a dark theme.
- **Modern touches.** Large, clear lettering for names, rounded corners, a map that zooms smoothly to the place found, brief visual feedback when ticking off.
- **Clear states.** The app tells you what to do when a place is empty and lets you know when the laptop is not responding.
- **Undo.** After a delete, a tick or a move, an "Undo" button appears.

## How it is hosted

The direction is settled; the specific technologies are chosen separately.

- **The interface** is hosted on GitHub, at the free address they provide.
- **The server and database** run on the laptop to begin with.
- **A tunnel** connects the interface to the laptop, without buying a domain.
- **Google login** also works on a page hosted on GitHub. The server checks each account before sending any data.

Keep in mind:

- The app works from outside only while the laptop is on, connected to the internet and not asleep.
- On the free plan, GitHub Pages requires a [public repository](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site). The interface code will be visible, but the household data does not go there.
- On iPhone, web notifications require the app to be added to the home screen.

### Technologies to discuss

| Part | Proposal | Why |
| --- | --- | --- |
| Server | Node.js | One language for the server, interface and MCP |
| Database | SQLite | A single file, no separate server |
| Search | MiniSearch | Small, tolerates typos, runs in the app |
| Tunnel | [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) | Fixed public address, available on all plans, still in beta |
| Notifications | Web Push | Reach the phone without a store app |

## What is not included now

- **After the first version:** database backup. How we do it is still to be decided.
- **Idea for another time:** adding from photos. You photograph a drawer, get a list of the recognised items and correct it.
- **Idea for another time:** an Android app, with an AI model that runs directly on the phone and sends commands to the MCP server on the laptop.
- **Not doing:** QR codes, tracking of lent items.
- **Not for now:** recipe suggestions.

## Still to decide

- [ ] Which AI model understands the spoken or written instructions and suggests tags? A local model on the laptop is free and private, but weaker and needs resources. An online one, paid per use, is more accurate, but receives the instructions and the item names.
- [ ] How many days ahead does the expiry alert come? Proposal: 3 days, then on the day of expiry.
- [ ] Who gets the notifications: everyone, or does each person choose? Proposal: each person turns them on on their own phone.
- [ ] Which Google addresses have access?
- [ ] The plans of the two floors and the storage places on each.
- [ ] The technologies in the table above.
