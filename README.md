# Clash Hall of Fame

The site for halloffame.clashclassic.com: every champion, the hand-picked inductees, who has the most titles, and the standing records.

It reads the same public Google Sheet as clashclassic.com, so champions, titles, names, pictures and records update by themselves. Team logos also come from clashclassic.com, so they only need adding there.

## Adding an inductee

The easy way: on clashclassic.com, open **Admin**, then **Hall of Fame**, then **Add an inductee**.

It saves to the **Inductees** tab of the mod sheet, one row per person. You can also type there directly:

| Column | What goes in it |
|---|---|
| Discord ID | Their ID from the Players tab. Leave it empty for someone who isn't a player |
| Name | Always fill this in. Players show under their current name from the Players tab |
| Year | The class they belong to, like 2026 |
| Reason | Why they were chosen |
| Picture | Optional image link. Empty uses their player picture |

Titles, events played, career stats and records fill in by themselves for anyone with a Discord ID.

## Files

| File | What it does |
|---|---|
| `config.js` | Sheet and main site addresses |
| `hall.css` | The look. Colours are at the top |
| `hall.js` | Reads the sheet and draws the pages |
| `CNAME` | The site's address |

Every change to `main` publishes the site.

## Link preview picture

The picture shown when the link is shared is the same one clashclassic.com uses, which follows its home page picture. The **Link preview** job on GitHub checks every half hour and republishes the site if it changed. GitHub pauses that job after 60 days without changes to this project: to turn it back on, open **Actions → Link preview → Enable workflow**.
