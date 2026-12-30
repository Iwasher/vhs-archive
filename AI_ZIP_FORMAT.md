# AI-Friendly VHS Archive `.zip` Pack Format (`schemaVersion: 1`)

Upload any `.zip` file matching this format inside **Settings → Upload VHS Pack (.zip)** to instantly add or update VHS entries with custom artwork, transparent title logo decals, photo albums, summaries, IMDb ratings, trailers, external links, and local Windows file paths.

## Zip Folder Structure

```text
my-vhs-pack.zip
├── manifest.json               # Required metadata & links
├── assets/                     # Optional custom textures (skipped sides use procedural wear art)
│   ├── front.png               # 1040 × 1880 px (front cover)
│   ├── back.png                # 1040 × 1880 px (back cover synopsis + credits)
│   ├── spine.png               # 260 × 1880 px (vertical spine)
│   ├── cassette-label.png      # 1024 × 384 px (cassette front sticker)
│   ├── cassette-edge.png       # 1024 × 160 px (cassette top/edge sticker)
│   └── logo.png                # Transparent PNG/SVG title logo decal for Focus Mode
└── album/                      # Optional gallery stills shown in the clickable logo summary overlay
    ├── still-01.jpg            # 16:9 widescreen recommended
    └── still-02.jpg
```

## `manifest.json` Schema

```json
{
  "schemaVersion": 1,
  "type": "vhs-pack",
  "entries": [
    {
      "id": "optional-stable-slug",
      "title": "Akira",
      "subtitle": "アキラ / NEO-TOKYO 2019",
      "year": "1988",
      "category": "1980s",
      "tags": ["ANIME", "CYBERPUNK", "HI-FI"],
      "director": "Katsuhiro Otomo",
      "runtime": "124 MIN",
      "format": "SP / NTSC / HI-FI STEREO",
      "studio": "STREAMLINE VIDEO",
      "catalogNumber": "STV-1988-001",
      "rating": "R",
      "caseStyle": "slipcase",
      "calloutNote": "neo-tokyo kinetic sci-fi",
      "description": "Printed synopsis rendered on the back of the physical VHS box.",
      "appDescription": "Editorial summary shown inside the clickable logo overlay (separate from physical box art).",
      "imdbScore": "8.0",
      "palette": {
        "primary": "#8f1f1b",
        "secondary": "#111014",
        "accent": "#e04f3e",
        "text": "#f4efe6",
        "paper": "#dfd6c7"
      },
      "links": {
        "trailerUrl": "https://www.youtube.com/watch?v=FtSLyL_e1P0",
        "localPath": "C:\\Movies\\Akira.mkv",
        "localPathType": "file",
        "extraLinks": [
          { "label": "IMDb", "url": "https://www.imdb.com/title/tt0094625/" },
          { "label": "Letterboxd", "url": "https://letterboxd.com/film/akira/" }
        ]
      },
      "assets": {
        "frontCover": "assets/front.png",
        "backCover": "assets/back.png",
        "spine": "assets/spine.png",
        "cassetteLabel": "assets/cassette-label.png",
        "cassetteSpine": "assets/cassette-edge.png",
        "logoDecal": "assets/logo.png",
        "album": [
          { "file": "album/still-01.jpg", "caption": "Highway chase opening sequence" },
          { "file": "album/still-02.jpg", "caption": "Neo-Tokyo skyline matte painting" }
        ]
      }
    }
  ]
}
```

## Notes for AI Generation
- **Multiple tapes:** Put any number of objects inside `"entries"` to batch-import an entire collection at once.
- **Stable updates:** Re-importing a pack with the same `"id"` (or same title + year slug) updates that tape cleanly instead of duplicating it.
- **Auto-wear:** Any uploaded `frontCover`, `backCover`, or `spine` automatically receives the app's reusable vintage cardboard wear layer (edge fraying, crease whitening, shelf rubs).
- **Case styles:** `"caseStyle"` must be `"slipcase"`, `"clamshell"`, or `"rigid_box"`.
- **Categories:** Any new `"category"` name is automatically added to the archive filter bar.
