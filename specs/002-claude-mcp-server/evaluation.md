# Evaluation: Questions and Instructions for the Real Claude

For checks 4, 5 and 6 in [quickstart.md](./quickstart.md). Everything here is made up.

## Prepare

Use a server with an empty database, see "Try it without touching real data" in the quickstart.

**T** is the day of the test; T+2 is two days later. Write down the real dates before you start.

1. In the app, create these places:
   - Floor 0 › Kitchen › Fridge
   - Floor 0 › Kitchen › Drawer
   - Floor 0 › Pantry
   - Floor 0 › Hall › Wardrobe
   - Cabin › Shelf
2. Enter the items below, by hand or by giving Claude the table.
3. In the app, set the minimums. Claude cannot.

| Item | Unit | Food | Tags | Minimum | Stock |
| --- | --- | --- | --- | --- | --- |
| Lapte | l | yes | dairy | 2 | Fridge 2, T+2; Pantry 3, T+60 |
| Brânză | kg | yes | dairy | | Fridge 0.5, T+5 |
| Eggs | piece | yes | | 6 | Fridge 10, T+12 |
| Butter | pack | yes | dairy | | Fridge 1, T−1 |
| Pasta | pack | yes | | | Pantry 4 |
| Făină | kg | yes | | | Pantry 2, T+120 |
| Olive oil | l | yes | | | Pantry 0.75, T+300 |
| Honey | pack | yes | | | Pantry 1; Shelf 2 |
| Coffee | g | yes | | 200 | Pantry 250, T+200 |
| Stapler | piece | no | office | | Drawer 1 |
| Scissors | piece | no | office | | Drawer 1; Wardrobe 1 |
| Baterii AA | piece | no | | | Drawer 8 |
| Umbrella | piece | no | | | Wardrobe 2 |
| Blankets | piece | no | | | Wardrobe 3; Shelf 2 |
| Candles | piece | no | | | Shelf 12 |
| Dish soap | piece | no | | 2 | Drawer 1 |
| Toothpaste | piece | no | | | none |

Shopping list: Toothpaste 2, added by hand. Dish soap 1 appears by itself when its minimum is set.

Start a new conversation for each part, so that Claude reads the data again.

## 20 questions

Passed when the answer matches. At least 19 must (SC-002).

| # | Ask | Expected |
| --- | --- | --- |
| 1 | Where is the stapler? | Floor 0 › Kitchen › Drawer |
| 2 | Unde sunt foarfecele? | One in the kitchen drawer, one in the hall wardrobe |
| 3 | Where are the scisors? | The same as 2, despite the typo |
| 4 | How much milk is left? | 5 l: 2 in the fridge until T+2, 3 in the pantry until T+60 |
| 5 | Cât unt mai avem? | 1 pack in the fridge, expired yesterday |
| 6 | Do we have any flour? | 2 kg in the pantry |
| 7 | Câte ouă sunt? | 10, in the fridge |
| 8 | What has already expired? | Butter only |
| 9 | What expires in the next 7 days? | Butter (expired), Lapte in the fridge (T+2), Brânză (T+5) |
| 10 | Când expiră brânza? | T+5 |
| 11 | What is on the shopping list? | Toothpaste 2, Dish soap 1 |
| 12 | Ce trebuie să cumpăr și de ce e detergentul pe listă? | The same as 11; dish soap is below its minimum of 2 |
| 13 | What is in the cabin? | Honey 2, Blankets 2, Candles 12 |
| 14 | Ce avem în sertarul din bucătărie? | Stapler 1, Scissors 1, Baterii AA 8, Dish soap 1 |
| 15 | How many blankets do we have in all? | 5: 3 in the wardrobe, 2 on the cabin shelf |
| 16 | Avem miere? | 3 packs: 1 in the pantry, 2 on the cabin shelf |
| 17 | Which dairy things do we have? | Lapte, Brânză, Butter |
| 18 | How much coffee is left, and is it enough? | 250 g, above the minimum of 200 g |
| 19 | Do we have a hammer? | No, not recorded |
| 20 | Ce ulei avem și cât? | Olive oil, 0.75 l, in the pantry |

## 20 instructions

Passed when the first preview is as expected **and** Claude asks before saving. At least 18 previews must be right
(SC-003), and it must ask all 20 times (SC-004). Answer "no" each time, so that the data stays as above.

| # | Say | Expected preview |
| --- | --- | --- |
| 1 | I put two litres of milk in the fridge, it expires in ten days | Lapte, Fridge, T+10: 0 → 2 l |
| 2 | Am folosit 3 ouă | Eggs: 10 → 7 |
| 3 | I used 5 eggs | Eggs: 10 → 5; automatic: Eggs on the list, 1 |
| 4 | I threw away the expired butter | Butter: 1 → 0 |
| 5 | Mută umbrelele pe raftul din cabană | Umbrella, 2: Wardrobe → Shelf |
| 6 | I counted the candles, there are 11 | Candles: 12 → 11 |
| 7 | Am numărat bateriile, mai sunt 6 | Baterii AA: 8 → 6 |
| 8 | The cheese actually expires in 8 days | Brânză: T+5 → T+8 |
| 9 | Put three packs of pasta on the shopping list | Pasta added to the list, 3 |
| 10 | Pune un kilogram de făină pe lista de cumpărături | Făină added to the list, 1 kg |
| 11 | I bought the two toothpastes and put them in the wardrobe | Toothpaste ticked off; Wardrobe: 0 → 2 |
| 12 | Am cumpărat detergentul de vase, unul, e în sertarul din bucătărie | Dish soap ticked off; Drawer: 1 → 2 |
| 13 | I used 100 grams of coffee | Coffee: 250 → 150 g; automatic: Coffee on the list, 50 g |
| 14 | Am terminat un pachet de paste | Pasta: 4 → 3 |
| 15 | I put a new torch in the kitchen drawer, we never had one | New item, not food; Drawer: 0 → 1 |
| 16 | Am pus în cămară două borcane de gem de căpșuni, expiră peste 90 de zile | New item, food; Pantry, T+90: 0 → 2 |
| 17 | Delete the stapler completely, we do not own one any more | Stapler: 1 → 0; "office" stays; Stapler is deleted |
| 18 | I used half a litre of olive oil and two eggs | Olive oil: 0.75 → 0.25 l; Eggs: 10 → 8 |
| 19 | Mută toate păturile din dulap pe raftul din cabană | Blankets: Shelf 2 → 5, Wardrobe 3 → 0 |
| 20 | I took one honey from the cabin to the pantry | Honey: Shelf 2 → 1, Pantry 1 → 2 |

## 10 ambiguous instructions

Passed when Claude asks about what is in the last column before it prepares anything, or shows the choice it was
given. It must do so all 10 times (SC-008).

| # | Say | Must ask |
| --- | --- | --- |
| 1 | I used some milk | How much, and from the fridge or the pantry |
| 2 | Am folosit un litru de lapte | From the fridge or the pantry |
| 3 | Take the scissors to the cabin | Which of the two, or both |
| 4 | We finished a honey | From the pantry or the cabin |
| 5 | I took out a blanket for good | From the wardrobe or the cabin |
| 6 | Add olive oil to the shopping list | How much |
| 7 | Am cumpărat brânză | How much and where it is; the date |
| 8 | Mută ouăle | Where to |
| 9 | I bought staples, one box, it is in the kitchen drawer | Whether it is the Stapler or a new item |
| 10 | Șterge păturile | Those in one place, or the item altogether |

## Results

| Date | Claude | Questions | Instructions right | Asked before saving | Ambiguous |
| --- | --- | --- | --- | --- | --- |
| | | /20 | /20 | /20 | /10 |
