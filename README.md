# Material evaluation, NPD/CIP and CTM forecasting dashboard

A web dashboard for solar module R&D, built for **RenewSys India**, Department of Innovations, in December 2026.

It brings three things into one place: the evaluation of new bill-of-materials (BOM) items, the stage gates of new product development, and the cell-to-module (CTM) power of the production lines.

> **Sample data only.** The company, plants, vendors, customers, production orders, test results, people, projects, stage documents and test plans in this repository are made up. RenewSys's own data, documents and logo are not included.

![Power bins and BOM forecast, with sample data](docs/images/forecast.png)

## My role

I am **Shakya Acharya**, Manager – R&D at RenewSys India. I led this project:

- defined what the dashboard has to do for R&D, Production and Purchase
- supplied the CTM model (`data/ctm/CTM_Fundamentals_Model.xlsx`) and the engineering rules behind power bins, delta bias and material qualification
- decided on the design and features, and reviewed each version

The code was written with Claude, Anthropic's AI assistant, to my requirements.

## What it does

| Area | Features |
|---|---|
| Material evaluation | Seven-step progress per evaluation, tests and samples per BOM item, decisions with named approvers, reports for the weekly Purchase review |
| NPD and CIP | Stage gates for new products, DMAIC tollgates for improvement projects, design records, owners and due dates |
| Line-wise CTM | Daily and monthly CTM per production line, from the plant's Excel workbook |
| Power bins and BOM forecast | Share of modules in each 5 Wp bin, up to six BOMs compared, cost and margin in ₹/Wp |
| CTM engine | A k-factor model (k3 to k15) that estimates module power from the BOM. A revised Excel workbook can be uploaded and its own formulas are used |
| About to get | Predicts what a production order will record, learned from earlier orders |
| Shared use | Field-by-field saving, change history, sign-in by Microsoft or password, search and a question box |

![NPD programmes, with sample data](docs/images/npd.png)

On a phone the sections move to a bar at the bottom, charts are drawn for the screen's width and tables become cards:

<img src="docs/images/phone.png" alt="Three phone screens with sample data" width="760">

## How it is built

- One Node.js server without any npm packages, and one page in plain JavaScript, HTML and CSS
- The CTM engine is checked against the Excel workbook: 110 sets of inputs, every factor
- The formula reader, Excel and Word export, PDF reports and charts are part of the code

| Folder | Holds |
|---|---|
| `src/` | The page: `ctm-model.js` and `ctm-book.js` (CTM engine), `bins.js` (power bins), `predict.js` (predictions), `dsg.js` and `plc.js` (stage gates), and the rest |
| `server/` | Sign-in, saving, history, access rules |
| `contract/` | The interface that raises test requests in a separate lab dashboard |
| `data/` | Sample data and the CTM workbook |
| `test/` | Automatic tests |

## Run it

Needs Node.js 20 or newer. There is nothing to install.

```
cp .env.example .env
npm start            # http://localhost:8000
npm run passwords    # lists the made-up sample accounts and their passwords
npm test             # engine and server tests
npm run test:lab     # the section inside a stand-in lab dashboard
```

To look at the page without a server, run `node scripts/build-lab.mjs --bins` and open `dist/lab-preview.html`.

The Word export of design records needs a company's own forms in `data/formats/` (`03.docx` to `08.docx`). They are not included.

## Use

Shown as a work sample. Not licensed for reuse or redistribution. The font Anek Latin has its own licence in `web/assets/`.
