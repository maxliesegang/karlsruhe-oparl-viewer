# GemeinderatsRadar

Search and browse the public papers of Karlsruhe's city council:
**[maxliesegang.github.io/karlsruhe-oparl-viewer](https://maxliesegang.github.io/karlsruhe-oparl-viewer/)**

The site covers papers, attachments, meetings, decisions and votes. Papers can be
filtered by district, faction and committee, and places are shown on a map.
Visitors can watch topics or papers and subscribe to feeds and calendars. The
interface is in German. This is a private project without involvement of the city.

It is a static [Astro](https://astro.build) site with [Pagefind](https://pagefind.app)
search, hosted on GitHub Pages. The data comes from
[karlsruhe-oparl-syndication](https://github.com/maxliesegang/karlsruhe-oparl-syndication),
a mirror of the city's OParl data.

## Development

Requires Node.js 26 and Git.

```bash
npm ci
npm run data:setup   # clones the data into syndication-data/
npm run dev          # http://localhost:4321
```

The first `npm run dev` builds the site once to create the search index. To
update the data later, run `git -C syndication-data pull --ff-only`.

| Command                     | Purpose                                             |
| --------------------------- | --------------------------------------------------- |
| `npm test`                  | Unit tests, no build needed                         |
| `npm run format`            | Format with Prettier                                |
| `npm run build:quiet`       | Full build into `dist/` without a log line per page |
| `npm run build:quick:quiet` | Same, without the search index                      |
| `npm run build:verify`      | Check the search bundle and size of a full build    |
| `npm run preview`           | Serve `dist/` locally                               |

Pushes to `main` and new council data trigger a
[deployment](.github/workflows/deploy.yml).

## Contributing

Report errors and ideas as [issues](https://github.com/maxliesegang/karlsruhe-oparl-viewer/issues).
Before opening a pull request, run `npm run format` and `npm test`, plus a full
build if you changed pages, data loading or search.

- [AGENTS.md](AGENTS.md): conventions and constraints, for people and coding agents
- [docs/search.md](docs/search.md): how search and watching work

## License

Code: [MIT](LICENSE). The base map in `public/stadtplan.json` contains data from
© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available
under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
