"""How Arciva works, for the assistant that explains it to the user.

Names of controls are in “quotes” and spelled as on the page. A test looks for each of
them in the source of the page, so that an explanation cannot outlive a control.
"""

from __future__ import annotations

from typing import Literal, NamedTuple

Page = Literal[
    "projects", "library", "people", "archive", "trash", "similar", "settings"
]


class Topic(NamedTuple):
    text: str
    #: Where to begin: a page, an open project, or an open photo of a project.
    place: Page | Literal["project", "photo"]
    #: What to press there, one after the other. Large and small screens may skip some.
    press: tuple[str, ...] = ()
    #: The part of the settings.
    section: Literal["ai", "photos", "sharing"] | None = None


_MORE = "More actions"
#: Wide screens have menus of their own for the photos.
_PHOTOS = f"Actions for these photos|{_MORE}"
_SHARE = f"Share and print|{_MORE}"
#: In a project, its name says how many photos are shared.
_GALLERY = (
    "Share gallery…|Share gallery|"
    "Share gallery of {n} photos…|Share gallery of {n} photo…"
)
#: Keep both topics in step with “Choose and rate” in shared/shortcuts.ts.
_RATING_KEYS = (
    "Use 1 to 5 for stars, 0 to remove the stars and 6 to 9 for color labels "
    "(red, yellow, green, blue). Purple has no key. P means “Pick”, X means "
    "“Reject” and U clears either mark."
)

TOPICS: dict[str, Topic] = {
    "basics": Topic(
        "The “Library” has every photo once. A project is a collection for a trip or a "
        "client; a photo can be in several and has its own rating and edits in each. "
        "Original files never change. Removing a photo from a project keeps it in the "
        "library. Finished projects go to the “Archive”. Phones have the same "
        "functions: a bar at the bottom and the menu “More actions”.",
        "projects",
    ),
    "import": Topic(
        "In the header, choose “Import photos into the library” or, in an open "
        "project, “Import photos into this project”. The dialog names the destination. "
        "On Projects open “Import photos or restore a backup” or the plus menu and "
        "choose “Import photos into the library”. There and in the library on touch "
        "devices, choosing files starts the import. With a mouse folders and drops "
        "work too. JPEG, PNG, TIFF, HEIC, AVIF and RAW are read. Exact duplicates are "
        "kept once. The import goes on while other pages are open. With the app "
        "installed on a phone, photos can be shared to Arciva from other apps.",
        "library",
        ("Import photos into the library",),
    ),
    "projects": Topic(
        "“New project” on the start page asks for a name. The pencil on a project "
        "opens its details: name, client, description, tags, “Cover”, “Archive” "
        "and “Delete…”. Deleting asks whether its photos go to the trash too. "
        "To add photos of the library, select them there and choose “Add to project”.",
        "projects",
        ("New project",),
    ),
    "find": Topic(
        "“Search photos” in the library searches names, cameras, dates, projects and "
        "what the photos show. “Search by meaning” takes whole questions, also with a "
        "date, stars or a name (Anna on the beach, summer 2024), if the "
        "AI functions or “Find animals and things” in the settings are on. "
        "“Photos that look like this” is in the info of a photo. “Filters” "
        "has stars, color, camera, lens and file type. “Dates” groups by day. "
        "Each project has its own “Filters” with search, and “Sort” above the photos.",
        "library",
        ("Search photos",),
    ),
    "people": Topic(
        "“People and things” in the library shows who and what Arciva recognises on "
        "the server. Tap somebody to see all photos, the least certain first; select "
        "wrong ones and choose “Not this person”. What looks like them leaves too. "
        "“Unknown faces” have nobody yet: select and name them. “Is this the "
        "same person?” joins two groups. Each answer improves the next guesses. "
        "Turned on in the settings, AI.",
        "people",
    ),
    "albums": Topic(
        "In the library, search or set “Filters”, then “Save as album…” and a name. "
        "The album stands above the filters from then on and always shows the photos "
        "that match now, also new ones.",
        "library",
        ("Filters", "Save as album…"),
    ),
    "select": Topic(
        "“Select” above the photos starts choosing several; “Select all” takes all "
        "shown. In a project on a computer, a click with Ctrl or Shift does it without "
        "“Select”. Then the actions apply to all selected photos.",
        "library",
        ("Select",),
    ),
    "rate": Topic(
        "Open a photo in a project. The rating controls are below it. "
        f"{_RATING_KEYS} In the grid, use “Filters” to see only the photos with "
        "the marks you chose. Shift + C compares two to four selected photos.",
        "photo",
        ("Pick",),
    ),
    "edit": Topic(
        "Open a photo in a project and choose “Edit”: “Exposure”, “Color”, “Curves”, "
        "“HSL”, “Detail”, “Split tone”, “Grain”, “Vignette”, “Geometry”. At the "
        "top of the part “Color” is the choice between “Color” and “Black & White”. "
        "“Grain” has that of kinds of film, such as “Classic 400”, and a “Simple” one; "
        "“Amount” sets how strong it is. Sliders save by themselves. “Auto” corrects "
        "exposure or color with values that suit the photo. “Undo” and “Redo” are "
        "above, “Reset all” removes every edit. The button “Hold to show the original” "
        "compares.",
        "photo",
        ("Edit",),
    ),
    "layers": Topic(
        "Open a photo in a project, choose “Edit” and “Layers”. “New layer” asks for "
        "the part that is meant: “Object”, “Background”, “Brush”, “Gradient”, "
        "“Circle”, “Brightness”, “Color” or “Whole photo”. Then all sliders change "
        "only this layer. Templates such as “Dodge & Burn”, “Darken the sky” or "
        "“Softer skin” are below: one press makes the layer, and the photo says what "
        "to do. To paint, choose the layer, on a large screen then “Mask”, and "
        "“Brush”; “Add” and “Remove” change what it does. The layers of “Dodge & Burn” "
        "turn the brush on when they are chosen. “Save as a template…” in the menu of "
        "a layer keeps it for other photos.",
        "photo",
        ("Edit", "Layers"),
    ),
    "crop": Topic(
        "Open a photo in a project, choose “Edit”, the part “Crop” and “Crop photo”. "
        "Drag the frame, choose an aspect ratio such as “1:1”, set the angle, and "
        "confirm with “Done”. “Auto” beside “Crop & Align” straightens the horizon. "
        "“Change crop” changes it again later, nothing is lost. Buildings whose walls "
        "lean towards each other: “Geometry” in the same part makes them upright with "
        "lines, which only the user can place. Choose “Vertical” for walls, "
        "“Horizontal” for edges that should be level, or “Both”, and draw "
        "two to four lines on the photo along such edges. The photo follows "
        "from the second one on. “Find lines” does it by itself and says if "
        "it finds none. The ends of a line can be dragged, “Done” finishes, "
        "“Change lines” brings them back, “Remove lines” takes them away. "
        "“Strength” below 100 % often looks more natural, “Proportions” helps if a "
        "building looks squashed. The crop gets smaller so that no empty corners stay.",
        "photo",
        ("Edit", "Crop", "Crop photo"),
    ),
    "copy edits": Topic(
        "Open the edited photo, “Actions” below it (on phones “More actions”), “Copy "
        "edits”. Select the others and choose “Paste edits” there (keys C and V). "
        "Crops stay. To keep a style for later, open “Looks” under “Edit” and save it "
        "with a name; there are built-in looks as well.",
        "photo",
        (_PHOTOS, "Copy edits"),
    ),
    "film": Topic(
        "Scans of negatives and slides: switch on “Analog photography” in “More "
        "actions” or in the settings, it is off for digital photographers. Then “Film "
        "development” is under “Edit” of a photo in a project, in the part “Develop”. "
        "“Develop photo” turns a negative into a photo and crops it to the picture. "
        "For a whole roll, select the photos and choose “Auto” (on phones "
        "“More actions”), “Develop film scans”. “Film” gives it the look of a kind of "
        "film such as “Warm 200”, “Print style” that of a paper. “Pick black” takes "
        "the film base from the clear edge if colors are off. Brightness, contrast "
        "and colors are in the parts “Light” and “Color”. “Auto” beside “Crop & Align” "
        "finds the picture again. “Film data…” adds film, camera, lens, exposure and "
        "frame numbers to the selected photos. The scans themselves do not change.",
        "project",
        ("More actions", "Analog photography"),
    ),
    "looks": Topic(
        "Open a photo in a project, “Edit”, “Looks”: built-in looks and your own saved "
        "ones. A look lies over the edits of the photo and moves no slider. “Strength” "
        "makes it weaker, “None” takes it away, “+ Save…” keeps the edits as a look. "
        "“Look from the assistant…” has two ways: “Like another picture…” takes a "
        "picture that is attached to the chat with the paper clip “Attach an example "
        "picture”: its look is measured and the photo developed until it fits. “In the "
        "style of…” does it in the style of a known photographer. The values of these "
        "two can be changed afterwards with all sliders.",
        "photo",
        ("Edit", "Looks", "Look from the assistant…"),
    ),
    "color chart": Topic(
        "For true colors, photograph a ColorChecker Classic as a RAW photo. Open it in "
        "a project, “Edit”, “Develop”, “Calibration”, “Use a color chart…”: the camera "
        "is calibrated, for this photo, the selected ones, or all of this camera. "
        "“Calibrate a camera…” on the page “Color profiles” saves a calibration "
        "without a project. “New film profile” there compares photos of the chart "
        "by a camera and on film, and gives other photos the colors of the film. "
        "Nothing changes until it is applied.",
        "library",
        ("Color profiles",),
    ),
    "lookup tables": Topic(
        "Open a photo in a project, “Edit”, “Lookup Table”: “Import a lookup table…” "
        "takes .cube, .3dl and HaldCLUT files (LUTs), “Strength” makes them "
        "weaker, and the colors of the photo can be saved as a table. The page "
        "“Color profiles” renames, deletes and downloads them.",
        "photo",
        ("Edit", "Lookup Table"),
    ),
    "versions": Topic(
        "Open a photo in a project, “Edit”, “Versions” beside “Reset all” (on phones "
        "below the tools): give the edits a name and save them. Then edit on, "
        "for example in black and white, and save that as well. A tap on a version "
        "brings all its edits back, with the crop. Versions belong to the photo in "
        "this project.",
        "photo",
        ("Edit", "Versions"),
    ),
    "turn": Topic(
        "“Actions” below the photos (on phones “More actions”) has “Turn left”, “Turn "
        "right” and “Turn upright”, which finds the right way by itself. In the "
        "library, select photos for the same actions. It applies in all projects.",
        "photo",
        (_PHOTOS, "Turn upright"),
    ),
    "dates": Topic(
        "Open a photo and choose “Actions” (on phones “More actions”, “Photo info”), "
        "then “Change capture date…”. “Set” one date, "
        "“Move” by days, hours and minutes for a camera with a wrong clock, or “From "
        "file” to return to the original date. The file itself does not change.",
        "photo",
        (_PHOTOS, "Photo info", "Change capture date…"),
    ),
    "texts": Topic(
        "Open a photo and choose “Actions” (on phones “More actions”, “Photo info”), "
        "then “Title and keywords…”. One photo shows its title, caption, "
        "keywords and copyright; for several, filled fields are set "
        "for all and keywords can be added or removed. The search finds them and "
        "exports contain them. The original file does not change.",
        "photo",
        (_PHOTOS, "Photo info", "Title and keywords…"),
    ),
    "export": Topic(
        "Open or select photos and choose “Export”. “To share” makes small JPEGs, "
        "“Full size” keeps all pixels, “To edit further” writes TIFF; “Own settings” "
        "has the rest, also a contact sheet. The location is only included if ticked. "
        "Phones can pass the photos on directly.",
        "photo",
        ("Export",),
    ),
    "social media": Topic(
        "Open a photo in a project. On phones open “More actions” first. Under "
        "“Share”, “Social media image…” puts it on a background in the format of a "
        "post or story. “Fill” cuts it to fill the format. Drag the photo to choose "
        "the section.",
        "photo",
        (_SHARE, "Share", "Social media image…"),
    ),
    "share gallery": Topic(
        "Shows photos to others with a link; they need no account. In a project "
        "“Share” at the top, in the library select photos first. For an open project "
        "photo on a phone choose “More actions”, “Share”, then “Share gallery…”. "
        "“What is the gallery for?” turns on what visitors need, and every option "
        "can be changed below. “Who should be able to open it?”: “Everybody "
        "with the link, on the internet” needs a gallery host, which the owner of the "
        "server connects once with “Set up now”. The other choice reaches only this "
        "computer, the own network or the address of this server, so mostly not "
        "clients. Then the title, “The link works” (30 days unless changed) and a "
        "password if wanted; “Create link” makes it. Visitors can do the same in both. "
        "“Put on the internet…” moves a gallery there later: the link changes, "
        "visitors begin anew, and what they said before stays visible for the owner. "
        "“Shared galleries” in the library lists all, with “Copy link”.",
        "project",
        (_SHARE, "Share", _GALLERY),
    ),
    "connect fly.io": Topic(
        "For galleries on the internet, the owner of the server connects a small "
        "server, the gallery host, once: Settings, “Sharing”. Clients see copies "
        "there, and nobody reaches Arciva from there. With Fly.io: an account there "
        "with a way to pay (about 15 cents a month without visitors), a token of "
        "Fly.io in “Token of Fly.io”, whole, also with FlyV1 at its beginning, a free "
        "“Name of the address”, then “Connect with Fly.io”. It takes some minutes. "
        "Arciva does not keep the token. For a gallery host that exists already, "
        "enter its name; the token can then be one for this application alone: fly "
        "tokens create deploy -a NAME -x 1h. It gets a new key, so another Arciva "
        "that uses it has to connect again. If the key is not accepted any more: "
        "“Update or connect again” with the same name. “Another server” is for a "
        "gallery host the user runs elsewhere. If Arciva says that the gallery host "
        "of this version is not published yet, no other token helps: the user has "
        "to publish an own build, see the page Gallery host of the documentation. "
        "If Fly.io refuses the token: it has ended, was not copied whole, "
        "or the name belongs to somebody else; try a new token, then another name.",
        "settings",
        ("Sharing", "Token of Fly.io|Update or connect again"),
        section="sharing",
    ),
    "fly.io single sign-on": Topic(
        "If Fly.io gives no personal token because an organisation requires single "
        "sign-on (SSO): this is a rule of Fly.io for accounts in such an organisation, "
        "not a mistake of the user. A token for only the own organisation may avoid "
        "it, and is safer. On the website of Fly.io: choose the own organisation, "
        "usually Personal, then Tokens. Or in a terminal where flyctl is logged "
        "in: fly tokens create org --org personal --name arciva --expiry 1h. "
        "Paste it whole into “Token of Fly.io” in the settings, “Sharing”. "
        "For a gallery host that exists, a token for this application is "
        "enough: fly tokens create deploy -a NAME -x 1h. Also check whether "
        "the browser is logged in at Fly.io with another account, such as "
        "that of an employer. Say that this has not been tried with every account.",
        "settings",
        ("Sharing", "Token of Fly.io|Update or connect again"),
        section="sharing",
    ),
    "selection of a client": Topic(
        "When sharing, tick “Let visitors choose photos”, and if wanted “Let visitors "
        "write comments and mark places”. Visitors press “Send selection to the "
        "photographer” when done. The button may name the photographer. "
        "“Shared galleries” in the library then shows “New feedback”. Open the "
        "gallery and choose “Use the selection…”. “Mark as picks in the "
        "project” gives these photos the mark of a pick, and “Filters” in the project "
        "shows only them; “Make a new project” collects them. “Let them change it "
        "again” or “Let visitors change it again” opens a sent selection.",
        "library",
        (_MORE, "Shared galleries"),
    ),
    "deliver finished photos": Topic(
        "Select the finished photos in the project, for example with “Filters” and the "
        "picks, then “Share gallery…” with “Deliver finished photos”, which turns on "
        "downloads in “Full size”. Visitors can load all at once. On the internet, the "
        "gallery host has 1 GB of storage, about 60 photos in full size, and sends 2 "
        "GB a day; after that all galleries are closed until midnight (UTC). For more "
        "photos: “For screens”, several galleries one after the other, or “Export” "
        "and send the files in another way. After later edits, “Update photos” in the "
        "gallery shows them with the same link.",
        "project",
        (_SHARE, "Share", _GALLERY),
    ),
    "similar": Topic(
        "“Similar photos” in the library shows groups that look nearly the same and "
        "suggests the best of each. Mark what can go and move it to the trash.",
        "library",
        (_MORE, "Similar photos"),
    ),
    "trash": Topic(
        "“Move to trash” is in “Actions” below the photos of a project, on phones in "
        "“More actions”, and in the library. The trash is reached "
        "from the library. “Restore” brings photos back with their projects and edits; "
        "“Delete for good” frees the space. After 30 days photos are deleted by "
        "themselves. Only the user can delete for good, not the assistant.",
        "library",
        (_MORE, "Trash"),
    ),
    "download everything": Topic(
        "Settings, “Download all originals”: one ZIP file with every photo as it was "
        "imported, a folder for each day, without edits.",
        "settings",
        ("Download",),
        section="photos",
    ),
    "storage": Topic(
        "Settings, “Storage”: how much of the disk is used and free, and about "
        "how many more photos fit. To make space, delete photos in the trash with "
        "“Delete for good”; removing them from a project frees nothing.",
        "settings",
        section="photos",
    ),
    "ai": Topic(
        "Settings, AI. Choose Claude Code (Anthropic) or Codex (OpenAI) for photos "
        "and the assistant per account. To switch, use “Turn off AI” first, choose "
        "the program, sign in if needed and use “Turn on AI”. For Codex, choose "
        "“Sign in with ChatGPT” and then “Open OpenAI sign-in”. Enter the device "
        "code only there. Never ask the user to share it. For Claude Code or an "
        "older server use “Copy command” in Settings and run it in a terminal on "
        "the server. A separate choice for "
        "search stays in place. Continuing a chat can send earlier messages to the "
        "new provider. “New chat” starts without them. "
        "When on, each imported photo is described, turned upright and "
        "gets suggested stars, shown apart from the user's own until taken over with "
        "“Use AI ratings”. A small version of each photo goes to the provider and "
        "counts towards the user's plan. The button to analyze older photos shows "
        "how many are left. "
        "“Search by meaning” there shows the two steps of a search, and neither needs "
        "a key. “1. Find candidates” lists the ways and whether each is on: “Search "
        "words”, which the chosen program makes from the question; the “Look of the "
        "photos”, compared on the server while “Find animals and things” is on; and, "
        "only with an own key, a comparison of the meaning by TensorX, which TensorX "
        "bills and which saves the request for search words that more than 120 "
        "described photos need. “2. Choose the photos”: Claude Code or Codex with the "
        "user's plan, or TensorX with the key, billed per search.",
        "settings",
        section="ai",
    ),
    "settings": Topic(
        "“Settings” on the start page, or “More actions”, “Settings”: light or dark, "
        "thumbnail size on phones, “Change password…”, “Add account…”, AI, “Storage”, "
        "“Download all originals”, and for the owner “Sharing” and “Server”.",
        "projects",
        (_MORE, "Settings"),
    ),
    "keyboard": Topic(
        "In a project, press ? for the list. On a wide screen, open “More actions” "
        "and choose “Keyboard shortcuts”. G shows the grid, D opens a photo. "
        f"{_RATING_KEYS} Shift + C compares two to four selected photos. "
        "C copies edits and V pastes them. F shows only the photo. With “Photo” "
        "selected in “Layers”, hold B to see the photo without edits. R turns it "
        "right and Shift + R turns it left.",
        "project",
        (_MORE, "Keyboard shortcuts"),
    ),
    "phone app": Topic(
        "Open Arciva in the browser of the phone and add it to the home screen: "
        "Android offers “Install”, on an iPhone it is in the share menu of Safari. "
        "Swipe between photos, pinch to zoom, tap once to see only the photo.",
        "projects",
    ),
    "assistant": Topic(
        "The assistant finds, sorts, rates, develops, turns, dates and exports photos "
        "and manages projects. Whole tasks can be handed over, such as sorting all "
        "photos by subject or editing thousands of photos; they go on when the page is "
        "closed. “Continue” goes on after an interruption, without doing anything "
        "twice. “Undo” below an answer takes everything back, for the newest 30 "
        "answers. “New chat” begins another conversation and keeps the ones before. "
        "The name of the chat at the top opens the list of all chats, with those of "
        "the open project first. Each can be renamed, moved to a project or to the "
        "archive, and deleted; “Archived chats” shows the archive. Deleting a chat "
        "keeps what was changed in the photos. The assistant works on one request at "
        "a time. It changes only a part of a photo, such as the sky or an animal, with "
        "a layer, and compares the edited photos of a project with measured values. "
        "It is also there while a photo fills the screen, and A opens it. "
        "The chat shares the screen with the page: beside it on computers, where "
        "its left edge can be dragged and “Half of the screen” gives each a half, "
        "and below it on phones. In dialogs such as the settings, “Assistant” at the "
        "top opens it beside them, and what was entered stays. It brings photos to the "
        "look of an attached picture or of a known photographer, and answers questions "
        "about photography from a checked collection. It asks before the trash and "
        "before large changes. It cannot "
        "import files from a device, delete for good, or change accounts.",
        "projects",
        ("Assistant",),
    ),
}
