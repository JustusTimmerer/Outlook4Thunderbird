# Charcoal Mail

## Listing summary

A charcoal Thunderbird palette with sender and reply-address checks, delivery routes and a full message header viewer.

## Listing description

With Thunderbird’s System theme selected, Charcoal Mail gives the toolbar and folder pane a dark palette with blue accents. If you choose another theme, its colors take precedence. The sender button works with either choice. Hover over it in the message toolbar to inspect the addresses, delivery hops and authentication results recorded in the message. Click it to read the original header, including repeated and folded fields.

An amber exclamation mark calls attention to differences such as a reply going outside the sender’s registered domain. The tooltip names the fields and explains the difference. It also identifies reported DMARC failures and says when the report’s origin is unverified. A question mark means the headers could not be read. Matching addresses do not authenticate the sender.

Sending agents, reply addresses and bounce addresses may use another mailbox or subdomain within a From address’s registered domain. Charcoal Mail checks that boundary using its bundled Public Suffix List, including the private suffixes used by hosting providers. If a sender or reply display name spells out a different email address from its mailbox, the tooltip identifies both addresses.

In the extension options, you can choose the full-header viewer’s font or apply a vertical reading pane with Favorite Folders above All Folders. Applying the layout changes Thunderbird’s saved view settings. You can adjust them later in the View menu. The interface includes English and German translations.

## Privacy statement

Charcoal Mail reads the displayed message’s headers to show sender information, routing and warnings. Opening the full-header viewer requests the original message from Thunderbird and displays the header section. Thunderbird may retrieve the message from your configured mail server. The add-on processes this information on your device. It sends no messages, headers, identifiers or usage data to the developer or to third-party services. It has no telemetry.

The font choice is stored locally. If you apply the optional layout, Thunderbird stores the view settings in your profile.

## Reviewer notes

- The extension uses the public theme and message display action APIs. The package requests `messagesRead` for header inspection and `theme` for the palette. It has no host permissions, content scripts, Experiment APIs or remote resources.
- Open a single message and hover over **Sender details**. Click it to open the header viewer. On a message with a Reply-To address outside the sender’s registered domain, **Check sender** shows an exclamation mark and its tooltip explains the reply destination.
- In the add-on options, change the header viewer font and open a header. **Apply classic mail layout** applies the native vertical layout and folder mode order to open mail tabs.
- Tested on Thunderbird 161.0 with local mail folders. The minimum supported version is 161.0.

## Rebuild from the source archive

Extract the source ZIP and run `python3 build.py --edition submission` in the extracted directory. The build uses Python’s standard library, merges the English and German message catalogs, and writes `dist/charcoal-mail-0.1.9.xpi`. The JavaScript, HTML and CSS are packaged directly from the source files. No downloads or installation of dependencies are required.

The distributed TeX Gyre Heros, Selawik and Noto Sans fonts carry their respective notices and licenses under `skin/fonts/` in the XPI.

The bundled Public Suffix List in `data/public_suffix_list.dat` preserves every upstream rule, the upstream version, commit and MPL 2.0 notice. This distribution omits contributor contact comments. [Upstream data](https://publicsuffix.org/list/public_suffix_list.dat)
