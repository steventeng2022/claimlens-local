# ClaimLens Local

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Check claims. Follow the evidence.**

**[Open the live demo](https://steventeng2022.github.io/claimlens-local/)**

ClaimLens helps you check a post or article before you share it. Paste the text and it splits it into claims, points out what needs checking, and links you to fact-checkers. You add the sources you find, and it builds a report.

It runs entirely in your browser. There is no API key, account, server or AI model, and your text is not uploaded.

It is based on [ClaimLens](https://github.com/steventeng2022/claimlens), a Traditional Chinese app that uses the OpenAI API to search for evidence.

## What it does

- Splits text into up to eight claims and sets opinions aside. In a longer text you can see the sentences that were left out and add any of them.
- For multi-sentence double quotes, shows a separate speaker label when a simple “said” attribution is present. Who said something and whether it is true are separate questions.
- Lets you edit a claim or split it in two. Put the cursor where the second claim starts and choose **Split at cursor**. Review both parts before saving. Existing sources stay with the first claim. Editing the text clears its previous quote attribution.
- Flags warning signs, such as unnamed sources, absolute wording, cause-and-effect claims, sensational wording and appeals to common knowledge, each with a question to answer. The words that caused a sign are marked in the claim.
- Suggests search words and links to Google Fact Check, Snopes, Full Fact, Google Scholar and Wikipedia. For a reported claim, it looks past phrases like “said that” when enough topic words follow. Check the suggestion if the speaker or location matters.
- Sets each claim's status from the sources you add: supported, contradicted, sources disagree, missing context, out of date or no evidence yet.
- Takes selected text from any page with a bookmark button. The **About** page has the link to drag to your bookmarks bar.
- Copies the report as a link that opens the same report in another browser. The whole report is inside the link, so there is no server. A report from a link is marked as someone else's and saved only if you choose to.
- Compares a post with its source on the **Compare** page: words that differ, numbers only in the post (with their minus sign, currency, size and unit), careful words that are gone, sentences where a “not” is only on one side, and new warning signs. It takes up to 5,000 characters for each text and saves nothing.
- Has a **Practice** page: read a made-up post, tick what is worth checking, and see what ClaimLens found. A round has six posts. Only your best score is saved, in this browser.
- Copies the report as Markdown and keeps the last 12 reports in the browser.
- Saves all reports as one backup file on the **History** page and restores them there or in another browser. Restoring adds the reports that are missing and never removes one. If they do not all fit, it asks first.
- Saves a selected claim as a local PNG, with its reader-added-source status (opinions are identified as not counted as a claim), up to three source names, an explicit no-verdict disclaimer, and an example marker where applicable. A matching text description can be copied or selected. Long text wraps; if a single image would be too large, the description is still available.

ClaimLens does not decide what is true. A warning sign means "worth checking", not "false".

## Quick start

Open `index.html` in a browser. There is nothing to install or build. Load the example to see how a report looks.

To run the tests, use Node.js 20 or later:

```bash
npm test
```

Run `node bench/keywords.js` to compare search suggestions with the previous results on 48 synthetic sentences. The script measures overlap with suggested terms using word F1, ignoring case and order, and lists any sentences that scored lower. This checks word choice only. It does not measure search results or factual accuracy.

The random text test uses seed `122` and 100 cases by default. A failure prints the seed, case number and a reduced input. To try a longer run with another seed, set `CLAIMLENS_SEED` and `CLAIMLENS_CASES` before running the test. For example, in a POSIX shell:

```bash
CLAIMLENS_SEED=859463 CLAIMLENS_CASES=2000 node --test test/random-text.test.js
```

## How it works

| File | Job |
| --- | --- |
| `rules.js` | The warning signs, written as a list that is easy to add to |
| `engine.js` | Splits text, applies the rules, works out statuses and search links. No page code. |
| `app.js` | The page: rendering, forms and saved reports |
| `posts.js` | The made-up posts for the Practice page |
| `test/` | Tests for the rules, the engine, the page and the practice posts |

**To add a warning sign,** add one entry to `rules.js` and its example sentences to `test/rules.test.js`. The tests fail if a rule has no examples.

**To add a practice post,** add it to `posts.js`, above the two posts without signs.

## Limits

- The rules match wording, not meaning. They miss some claims and flag some harmless sentences. Accuracy has not been measured.
- It reads English text only. It says so when a text looks like another language, but it can miss this in a short text.
- It cannot read a web page from its address. Paste the text instead.
- The bookmark button passes the text on in the part of the address after `#`. Browsers do not send that part to the server, but your browser's own history may keep it. It takes up to 20,000 characters.
- Anyone with a report link can read that report, and the browser's own history may keep the link. Some apps cut long links, and a report over about 22,000 characters does not fit in one. Use **Copy report** for those.
- Opening a search link sends the search words to that site. The page also loads fonts from Google Fonts.
- Anyone who has a backup file can read all the reports in it. A damaged file, or one over 10 MB, is not restored.
- Reports are saved in one browser only. If browser storage is unavailable or full, you can still edit and copy the current report, but it may not appear in History.

## Contributing

Bug reports, documentation improvements, and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Original project code and documentation are available under the [MIT License](LICENSE), copyright © 2026 steventeng2022. Keep the copyright and license notices when redistributing.

Fonts and linked sources keep their own licenses and terms.
