# IPO prospectus analyser on GitHub Pages

The same page as the Claude artifact: design, OYO report, PDF reader, valuation, saved reports, new analyses and the online price search.

## Put it online, using only the GitHub website

1. Sign in at https://github.com, choose **+**, then **New repository**. Name it `ipo-analyser`, choose **Public** and press **Create repository**.
2. On the next page choose **uploading an existing file**. Drag in everything inside this folder, not the folder itself, so that `index.html` sits at the top level. Press **Commit changes**.
3. Open **Settings**, then **Pages**. Under **Branch** choose `main` and `/ (root)`, then **Save**.
4. Wait a few minutes and reload that page. Your address is `https://YOURNAME.github.io/ipo-analyser/`.

To change something later, upload the changed file again under the same name.

## How new analyses reach Claude

GitHub Pages only serves files, so it cannot keep an API key secret. Never put your key in any of these files. There are two ways to run analyses, set in `config.js`:

**1. Each person uses their own key.** This is how the files are set now. The page asks for an Anthropic API key from https://platform.claude.com. The key stays in that browser tab, goes only to Anthropic, and is forgotten when the tab closes. That person's account pays. This suits your own use. GitHub does not allow Pages sites to be used for sensitive transactions such as handling passwords, and a page that asks the public for keys may fall under that.

**2. Visitors need no key.** This suits a link you share. Set up `ipo-website.zip` on Cloudflare first, then:
   - in that folder's `wrangler.jsonc`, set `"ALLOWED_SITE": "https://YOURNAME.github.io"` (no slash or folder at the end) and run `npx wrangler deploy`
   - in this repository, open `config.js`, press the pencil, put your `workers.dev` address between the quotes after `server:`, and commit

Your account then pays, within the daily limit set on the server. The Cloudflare copy is also a complete website by itself, so you only need both if you want the github.io address.

## The files

| File | What it does |
|---|---|
| `index.html`, `style.css` | The page and its design |
| `config.js` | The two settings: server address and Claude model |
| `app.js` | Reading the PDF, running the steps, drawing the report |
| `core.js` | Finding sections, checking quotes, the valuation and the recommendation rule |
| `oyo.js`, `sample.js` | The OYO report and the made-up example |
| `backend.js` | Talks to Claude. Built from `source/`; do not edit it by hand |
| `source/` | Readable source of `backend.js`, including what Claude is asked (`prompts.cjs`) |
| `pdf.min.js`, `pdf.worker.min.js` | Mozilla pdf.js 3.11.174, Apache License 2.0 |

To change what Claude is asked, edit `source/prompts.cjs`, then run `npm install` and `npm run build` inside `source`, and upload the new `backend.js`. Everything else can be edited directly.
