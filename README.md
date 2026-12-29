# ClaimLens Local

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Check claims. Follow the evidence.**

**[Open the live demo](https://steventeng2022.github.io/claimlens-local/)**

ClaimLens helps you check a post or article before you share it. Paste the text and it splits it into claims, points out what needs checking, and links you to fact-checkers. You add the sources you find, and it builds a report.

It runs entirely in your browser. There is no API key, account, server or AI model, and your text is not uploaded.

It is based on [ClaimLens](https://github.com/steventeng2022/claimlens), a Traditional Chinese app that uses the OpenAI API to search for evidence.

## What it does

- Splits text into up to eight claims and sets opinions aside.
- Flags warning signs, such as unnamed sources, absolute wording, cause-and-effect claims, sensational wording and appeals to common knowledge, each with a question to answer.
- Suggests search words and links to Google Fact Check, Snopes, Full Fact, Google Scholar and Wikipedia.
- Sets each claim's status from the sources you add: supported, contradicted, sources disagree, missing context, out of date or no evidence yet.
- Copies the report as Markdown and keeps the last 12 reports in the browser.

ClaimLens does not decide what is true. A warning sign means "worth checking", not "false".

## Quick start

Open `index.html` in a browser. There is nothing to install or build. Load the example to see how a report looks.

To run the tests, use Node.js 20 or later:

```bash
npm test
```

## How it works

| File | Job |
| --- | --- |
| `rules.js` | The warning signs, written as a list that is easy to add to |
| `engine.js` | Splits text, applies the rules, works out statuses and search links. No page code. |
| `app.js` | The page: rendering, forms and saved reports |
| `test/` | Tests for the rules and the engine |

**To add a warning sign,** add one entry to `rules.js` and its example sentences to `test/rules.test.js`. The tests fail if a rule has no examples.

## Limits

- The rules match wording, not meaning. They miss some claims and flag some harmless sentences. Accuracy has not been measured.
- It reads English text only.
- It cannot read a web page from its address. Paste the text instead.
- Opening a search link sends the search words to that site. The page also loads fonts from Google Fonts.
- Reports are saved in one browser only.

## Contributing

Bug reports, documentation improvements, and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Original project code and documentation are available under the [MIT License](LICENSE), copyright © 2026 steventeng2022. Keep the copyright and license notices when redistributing.

Fonts and linked sources keep their own licenses and terms.
