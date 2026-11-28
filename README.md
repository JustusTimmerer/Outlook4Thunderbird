# Outlook Classic Style for Thunderbird

Outlook Classic Style brings a charcoal reading pane, flat message list and compact folder tree inspired by Outlook Classic to Thunderbird. Its default font is TeX Gyre Heros, an open-source Helvetica substitute. The font applies to the folders, message list, reading pane and plain-text mail. [TeX Gyre Heros](https://ctan.org/pkg/tex-gyre-heros)

The full add-on for Thunderbird 161.x is available under **Releases**. [Same inbox in stock Thunderbird](review/thunderbird-vanilla-175.png) · [Add-on source](addon/)

![Outlook Classic Style showing a sample inbox and the reading pane](review/outlook-classic-same-inbox-175.png)

## Submission edition

**Charcoal Mail** is the independently installable public-API edition. It applies a dark palette, shows sender warnings and routing details on a native message toolbar button, and opens the original header. It offers the native vertical layout and Favorite Folders as an explicit choice. The full edition provides the custom card heights, body excerpts, inline avatar, message actions, date and application typography. Charcoal Mail’s font choice applies to its full-header viewer. To build it, run `python3 build.py --edition submission`. [Source](submission/) · [Privacy statement and reviewer notes](SUBMISSION.md)

The two editions have separate add-on IDs. Charcoal Mail applies its palette over Thunderbird’s System theme. An explicitly selected theme keeps its own colors. The screenshots show the same synthetic inbox with each message addressed to a reserved test domain.

## Install or update

Download `outlook-classic-style-0.1.9.xpi` from the release. In Thunderbird, open **☰ → Add-ons and Themes → Extensions**, open the gear menu and select **Install Add-on From File…**. In German the command is **Add-on aus Datei installieren…**. The XPI updates an existing **Classic Mail** or **Outlook Classic Style** installation.

## Choose a font

Open **Erweiterungen → Outlook Classic Style** and click its options button (gear). Under **Schriftart der E-Mail-Ansicht**, choose **TeX Gyre Heros (Helvetica-Stil)**, **Outlook (Segoe UI / Selawik)** or **Noto Sans**. A saved choice takes effect immediately and carries over through updates. Thunderbird uses Heros when there is no saved choice. Messages with their own HTML typography retain it.

The package includes the regular, italic, bold and bold italic OpenType faces of TeX Gyre Heros. The Outlook option prefers installed Segoe UI and falls back to bundled Selawik. The Noto Sans option also includes a local fallback. [Heros source and attribution](addon/skin/fonts/heros/NOTICE.txt) · [GUST Font License](addon/skin/fonts/heros/GUST-FONT-LICENSE.txt) · [Noto Sans release](https://github.com/notofonts/latin-greek-cyrillic/releases/tag/NotoSans-v2.015) · [Noto Sans license](addon/skin/fonts/NotoSans-LICENSE.txt) · [Microsoft Selawik](https://github.com/microsoft/Selawik) · [Selawik license](addon/skin/fonts/LICENSE.txt)

## Inspect a sender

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

- Drag either pane divider to adjust the width. The folder tree meets the message list at a single divider.
- Date-sorted cards show day headings. With **Group by Sort** enabled, the compact date bars are collapsible.
- Under **Settings → Appearance**, two-line cards show sender, time and subject. Three-line cards add a body excerpt. A blue rail marks unread mail.
- The reading pane groups the light/dark switch with Reply, Forward and the other actions. The horizontal three-dot button opens **More**. The full weekday, calendar date and time appear below the actions on the right, including for today’s mail. They follow Thunderbird’s **Date and Time Formatting** settings. [Thunderbird’s regional formatting settings](https://support.mozilla.org/en-US/kb/customize-date-time-formats-thunderbird)
- **Favoriten-Ordner** sits above the account tree. Right-click a folder and select **Favoriten-Ordner** to include it. Right-click the Mail toolbar to customize **Verfassen**, **Abrufen** and the other buttons.
- Disable the extension in **Erweiterungen** to restore Thunderbird’s appearance. On a normal quit it also restores the layout, card view, folder modes and toolbar it changed. A compatible restart reapplies the styling and respects subsequent user changes.

## APIs and permissions

The package requests `messagesRead` and `scripting`. Public Thunderbird APIs configure Mail tabs, format mailbox addresses, read excerpts and headers, display the full header in an extension window, and style the message body when Thunderbird’s dark reader is enabled. [Mail tabs](https://webextension-api.thunderbird.net/en/mv2/mailTabs.html) · [Mailbox parser](https://webextension-api.thunderbird.net/en/mv2/messengerUtilities.html) · [Messages](https://webextension-api.thunderbird.net/en/mv2/messages.html) · [Scripting](https://webextension-api.thunderbird.net/en/mv2/scripting.html)

Thunderbird’s **full access** prompt comes from the bundled Experiment. It attaches the sender controls to the native reader, adjusts native card and group heights, arranges the toolbar, observes the dark-reader switch and restores settings at shutdown. The add-on and its fonts run locally. [Thunderbird Experiments](https://developer.thunderbird.net/add-ons/mailextensions/experiments)

## Build and verification

Run `python3 build.py --source` from this directory to produce the two XPIs and the public edition’s source ZIP. Use `python3 build.py --edition submission` for the submission XPI alone. Run `node --test tests/review.test.cjs` for the regression tests. The full edition targets Thunderbird 161.x because its native styling and virtualized message list depend on that version’s UI.

Version 0.1.8 passed 39 automated tests. The 23 sender scenarios were also opened as local messages in each edition on Thunderbird 161.0. Checks covered same-domain aliases and delegates, misleading display names, lookalike and private-hosting domains, UTF-8 and MIME-encoded addresses, unreadable entries and conflicting authentication claims. The public XPI passed all 82 local reviewer checks and rebuilt byte-for-byte from its source archive. [Sender scenarios](tests/sender-scenarios.json) · [Regression tests](tests/review.test.cjs)

Tested in a separate German profile on Flathub Thunderbird 161.0 at 175% scaling. A 12,036-message sample inbox covered grouped scrolling, collapsing and expanding dates, keyboard navigation, two- and three-line cards, and dragging both pane dividers. Sender tests covered multiple authors, a changed reply address, forwarding, duplicate headers, reported DMARC failures, and rapid message switches. The font update was tested from 0.1.2 with no saved choice and from 0.1.3 with Noto Sans selected. Checks covered switching all three fonts in the mail UI, live changes in the full-header viewer, the dark-reader switch, two-line cards and loading all four bundled Heros faces in the reader.

The 0.1.5 update was tested from 0.1.4 at 100%, 150% and 175%, with 12- and 16-pixel interface fonts. Checks covered narrow reading panes, split reply buttons, keyboard access to More and the light/dark switch, and standalone message windows. German, US English and custom date patterns were checked with today’s mail, a timestamp crossing midnight locally, a missing recipient and invalid dates.

Version 0.1.6 was checked in two isolated Thunderbird 161.0 profiles. The public XPI passed 82 checks in Thunderbird's reviewer tool 2.8.1 with zero findings and rebuilt byte-for-byte from its source ZIP. Live checks covered sender warnings, original headers, theme changes, and both sides of the Return-Path domain comparison. The full edition also passed 144 reader layout checks at 100%, 150% and 175%, plus grouped scrolling in the 12,036-message folder, keyboard navigation, live regional date changes and recovery with a damaged settings backup.
