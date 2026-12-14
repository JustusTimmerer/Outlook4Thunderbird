# Outlook Classic Style for Thunderbird

Outlook Classic Style brings a charcoal reading pane, flat message list and compact folder tree inspired by Outlook Classic to Thunderbird. Its default font is TeX Gyre Heros, an open-source Helvetica substitute. The font applies to the folders, message list, reading pane and plain-text mail. [TeX Gyre Heros](https://ctan.org/pkg/tex-gyre-heros)

Version 0.1.13 targets Thunderbird 161.x through 163.x and has been tested on the 163 beta. Build it from this checkout with `python3 build.py`. [Same inbox in stock Thunderbird](review/thunderbird-vanilla-175.png) · [Add-on source](addon/)

![Outlook Classic Style showing the same sample inbox and the reading pane](review/outlook-classic-same-inbox-175.png)

## Install or update

For a published version, download its XPI from **Releases**. For this checkout, run `python3 build.py` and use the XPI in `dist/`. In Thunderbird, open **☰ → Add-ons and Themes → Extensions**, open the gear menu and select **Install Add-on From File…**. In German the command is **Add-on aus Datei installieren…**. The XPI updates an existing **Classic Mail** or **Outlook Classic Style** installation.

## Languages and translations

The add-on’s settings, sender warnings, tooltips and full-header viewer are available in **English and German**. If a translation is missing for your language, the add-on falls back to English. Thunderbird supplies its own menu labels and headings such as “Today”. Dates and times follow your Thunderbird regional settings.

We welcome new languages and corrections to existing translations. Even one clearer sender warning helps. To contribute without editing code, open an issue with the language, the text you saw and your suggested wording. [Suggest a translation](https://github.com/JustusTimmerer/Outlook4Thunderbird/issues/new)

To send a translation as a pull request, copy the English catalog to `addon/_locales/<locale>/messages.json`. For example, French uses `addon/_locales/fr/messages.json`.

1. Set the `pageLanguage` message to your language tag, such as `fr`. Translate the `message` values you want to contribute. You can omit entries you haven’t translated yet. [English catalog](addon/_locales/en/messages.json) · [German example](addon/_locales/de/messages.json)
2. Keep message keys, placeholder definitions and tokens such as `$FIELDS$` and `$REASON$`. You can move the tokens to suit the grammar. Keep mail header names such as `From` and `Reply-To` recognizable so readers can find them in the original message.
3. Run `node --test tests/review.test.cjs` to check the catalog, then open a pull request. The build picks up new language folders automatically.

## Choose a font

Open **Add-ons and Themes → Extensions → Outlook Classic Style** and click its options button (gear). Under **Mail interface font**, choose **TeX Gyre Heros (Helvetica style)**, **Outlook (Segoe UI / Selawik)** or **Noto Sans**. A saved choice takes effect immediately and carries over through updates. Thunderbird uses Heros when there is no saved choice. Messages with their own HTML typography retain it.

The package includes the regular, italic, bold and bold italic OpenType faces of TeX Gyre Heros. The Outlook option prefers installed Segoe UI and falls back to bundled Selawik. The Noto Sans option also includes a local fallback. [Heros source and attribution](addon/skin/fonts/heros/NOTICE.txt) · [GUST Font License](addon/skin/fonts/heros/GUST-FONT-LICENSE.txt) · [Noto Sans release](https://github.com/notofonts/latin-greek-cyrillic/releases/tag/NotoSans-v2.015) · [Noto Sans license](addon/skin/fonts/NotoSans-LICENSE.txt) · [Microsoft Selawik](https://github.com/microsoft/Selawik) · [Selawik license](addon/skin/fonts/LICENSE.txt)

## Mail Header Forgery Alerts

**Spot a fake bank alert before you reply.** A “Your bank account will be deleted in 48 hours if you don’t act!” email might put your bank’s address in `From` and direct replies to an unrelated domain. Outlook Classic Style flags `Reply-To` with an amber warning right in the reading pane. The add-on reads the headers locally, checks whether email addresses embedded in display names match the actual mailboxes, and uses the bundled Public Suffix List to compare the registered domains of reply, sending and bounce addresses with `From`. It also flags problems such as a missing `From` or a repeated `Reply-To`. Scams with consistent headers can still slip through, and legitimate mail can also trigger a warning.

![Thunderbird flags a sample bank alert because replies go to verify@bank-support-48h.example, outside the claimed sender’s domain](review/sender-warning.png)

The reading pane shows the subject above the sender’s name and full email address. Hover over the sender or their initials, or focus either with the keyboard, to see all recorded sender and reply addresses, forwarding fields, delivery hops and authentication results. Click the initials, the tooltip or an amber warning to open the full original header. The viewer preserves repeated fields, folding and source order. It displays invisible direction and control characters explicitly.

An amber warning names the fields that disagree. It appears when any of these checks finds a discrepancy.

- A display name in From, Reply-To, Sender, Resent-From or Resent-Sender contains an email address different from the mailbox in that entry. This includes two different mailboxes at the same domain. Unicode and Punycode spellings of the same domain compare equally. [Internationalized domain equivalence](https://www.rfc-editor.org/rfc/rfc5890.html#section-2.3.2.4)
- A Sender, Resent-From or Resent-Sender mailbox falls outside every From address’s registered domain. A team can delegate sending or resending to another mailbox under its domain. All of those addresses remain visible in the tooltip. [Originator fields](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.2) · [Resent fields](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.6)
- A Reply-To destination falls outside every From address’s registered domain. For example, mail from `gitlab@mg.gitlab.com` can direct replies to `noreply@gitlab.com` without a mismatch warning. If several reply addresses are present, the warning identifies the outside destinations and the tooltip lists every address.
- Return-Path and From use different registered domains. A bounce address at `mail.firefox.com` matches `firefox.com`. A name such as `firefox.com.example.net` belongs to `example.net` and produces a warning. The bundled Public Suffix List also keeps independently registered names under `co.uk` and separate tenants under private suffixes such as `github.io` distinct. Unknown suffixes require an exact match. [Public Suffix List](https://publicsuffix.org/list/)
- From is missing or repeated, or a From or Reply-To entry has no readable mailbox, even alongside a readable address.
- More than one Reply-To field is present, a Sender field is ambiguous, or a message with multiple authors lacks a Sender mailbox.

**What can be authenticated?** A receiving mail server can establish that the visible From domain authorized a message when either SPF passes for an aligned envelope-sender domain or a valid DKIM signature uses an aligned signing domain. DMARC defines how the receiver determines this alignment. Reply-To specifies where a reply will go. The add-on’s local registered-domain comparison helps explain that destination even when DMARC passes. [DMARC identifiers and alignment](https://www.rfc-editor.org/rfc/rfc9989.html#section-4.4) · [DMARC organizational-domain discovery](https://www.rfc-editor.org/rfc/rfc9989.html#section-4.10) · [From, Sender and Reply-To](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.2)

A message can carry its own `Authentication-Results` text. A trustworthy verdict requires a known receiving service that removes or disregards outside claims made in its name. Thunderbird exposes the stored headers to the add-on. It shows a reported DMARC failure with its origin marked unverified and keeps address warnings visible alongside a reported pass. Matching headers alone leave the sender’s identity unresolved. Forwarding and mailing lists can also disrupt legitimate authentication. [Authentication-Results trust boundary](https://www.rfc-editor.org/rfc/rfc8601.html#section-7.1) · [Indirect mail flows](https://www.rfc-editor.org/rfc/rfc7960.html#section-3.2) · [Thunderbird header API](https://webextension-api.thunderbird.net/en/mv2/messages.html#getheaders-messageid-options)

## Layout and controls

- In a mail folder, type in the top toolbar search field to filter the current message list. **Ctrl+K** (**Cmd+K** on macOS) focuses the field. **Esc** clears its text. The Quick Filter bar lets you choose which fields to match and combine your search with filters such as **Unread**.
- Drag either pane divider to adjust the width. The folder tree meets the message list at a single divider.
- Date-sorted cards use Thunderbird’s **Group by Sort** with the same standalone, collapsible headings in every folder. The add-on sets this default the first time it displays a folder sorted by date. Later changes in Thunderbird’s sort menu are saved for that folder.
- Under **Settings → Appearance**, two-line cards show sender, time and subject. Three-line cards add a body excerpt. A blue rail marks unread mail.
- The reading pane groups the light/dark switch with Reply, Forward and the other actions. The horizontal three-dot button opens **More**. The full weekday, calendar date and time appear below the actions on the right, including for today’s mail. They follow Thunderbird’s **Date and Time Formatting** settings. [Thunderbird’s regional formatting settings](https://support.mozilla.org/en-US/kb/customize-date-time-formats-thunderbird)
- **Favoriten-Ordner** sits above the account tree. Right-click a folder and select **Favoriten-Ordner** to include it. Right-click the Mail toolbar to customize **Verfassen**, **Abrufen** and the other buttons.
- Disable the extension in **Erweiterungen** to restore Thunderbird’s appearance. On a normal quit it also restores the layout, card view, folder modes and toolbar it changed. A compatible restart reapplies the styling and respects subsequent user changes.

## APIs and permissions

The package requests `messagesRead` and `scripting`. Public Thunderbird APIs configure Mail tabs, format mailbox addresses, read excerpts and headers, display the full header in an extension window, and style the message body when Thunderbird’s dark reader is enabled. [Mail tabs](https://webextension-api.thunderbird.net/en/mv2/mailTabs.html) · [Mailbox parser](https://webextension-api.thunderbird.net/en/mv2/messengerUtilities.html) · [Messages](https://webextension-api.thunderbird.net/en/mv2/messages.html) · [Scripting](https://webextension-api.thunderbird.net/en/mv2/scripting.html)

Thunderbird’s **full access** prompt comes from the bundled Experiment. It attaches the sender controls to the native reader, adjusts native card and group heights, arranges the toolbar, observes the dark-reader switch and restores settings at shutdown. The add-on and its fonts run locally. [Thunderbird Experiments](https://developer.thunderbird.net/add-ons/mailextensions/experiments)

## Build and verification

From a checkout or an extracted source ZIP, run `python3 build.py` to create the installable XPI in `dist/`. Run `node --test tests/review.test.cjs` for the regression tests. Both commands work offline using the standard libraries supplied with Python and Node.js. To reproduce a published XPI, check out its matching release tag. To make a source ZIP that someone else can build and test, run `python3 build.py --source`.

On Thunderbird 163.0b2, a disposable profile with three local messages verified that all three body previews appeared, the toolbar filter narrowed the list to the matching message, Escape restored all three, and removing the extension removed its search field, previews and font marker. Its native styling and virtualized message list depend on Thunderbird’s UI. The toolbar filter was tested on 161.0 and 162.0 with typing, Enter, Escape, tab switching, pinned searches, the Unread filter and disabling the extension. The 23 sender scenarios were opened as local messages on Thunderbird 161.0. Checks covered same-domain aliases and delegates, misleading display names, lookalike and private-hosting domains, UTF-8 and MIME-encoded addresses, unreadable entries and conflicting authentication claims. [Sender scenarios](tests/sender-scenarios.json) · [Regression tests](tests/review.test.cjs)

Tested in a separate German profile on Flathub Thunderbird 161.0 at 175% scaling. A 12,036-message sample inbox covered grouped scrolling, collapsing and expanding dates, keyboard navigation, two- and three-line cards, and dragging both pane dividers. Sender tests covered multiple authors, a changed reply address, forwarding, duplicate headers, reported DMARC failures, and rapid message switches. The font update was tested from 0.1.2 with no saved choice and from 0.1.3 with Noto Sans selected. Checks covered switching all three fonts in the mail UI, live changes in the full-header viewer, the dark-reader switch, two-line cards and loading all four bundled Heros faces in the reader.

The 0.1.5 update was tested from 0.1.4 at 100%, 150% and 175%, with 12- and 16-pixel interface fonts. Checks covered narrow reading panes, split reply buttons, keyboard access to More and the light/dark switch, and standalone message windows. German, US English and custom date patterns were checked with today’s mail, a timestamp crossing midnight locally, a missing recipient and invalid dates.

Version 0.1.6 passed 144 reader layout checks at 100%, 150% and 175%, plus grouped scrolling in the 12,036-message folder, keyboard navigation, live regional date changes and recovery with a damaged settings backup.

## AI Disclaimer

Everything in this readme, except this paragraph, is written by Codex. 
The Code is AI, many implementation details are AI and I did not review the code in detail by hand. 
My own part in this: I had the use case - recently switching from Windows to Linux. And I'd consider myself a power user who greatly appreciates a good UI. Being faced with the alternatives to Outlook I basically gave Codex a screenshot and told it to replicate the look. 
A lot of fine tuning, testing, reprompting, security checks if everything works as intended were done by me. I am a developer myself, so I know what to look for and I hope I did my due dilligence to not ship the next slop product I tried to escape from when running from Microsoft. 
This is by no means a completed product. It simply is good enough for me to use it myself and I was asked to share it, so here we are. 
A lot of languages are not supported yet. Likely some other features are missing as well. If you want to contribute, do so. If you are no dev yourself and would like another language featured, I can implement that for you free of charge. I just don't want to implement all languages ahead of time without there being a single user. 

## License

The project’s original code, documentation and translations are available under the MIT License. You can use, modify and redistribute them, including commercially. Include the copyright and permission notice with copies or substantial portions. [MIT License](LICENSE)

The bundled fonts and data carry their own licenses. TeX Gyre Heros uses the GUST Font License, Selawik and Noto Sans use the SIL Open Font License 1.1, and the Public Suffix List uses the Mozilla Public License 2.0. [Heros](addon/skin/fonts/heros/GUST-FONT-LICENSE.txt) · [Selawik](addon/skin/fonts/LICENSE.txt) · [Noto Sans](addon/skin/fonts/NotoSans-LICENSE.txt) · [Public Suffix List notice](addon/data/public_suffix_list.dat#L1-L3)
