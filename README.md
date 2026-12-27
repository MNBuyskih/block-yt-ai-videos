# Block AI Videos for YouTube

Chrome extension that blocks AI-generated videos and Shorts in YouTube recommendations.

- Checks YouTube's own "Made with AI" label
- Catches clear signs in titles and hashtags
- Lets you block channels
- Hides videos completely or dims them, and shows the number blocked on the icon

## Install from source

1. Open `chrome://extensions` and turn on Developer mode.
2. Click "Load unpacked" and select this folder.

## Tests

```
node --test test/detect.test.js
```

## Privacy

See [PRIVACY.md](PRIVACY.md).

Not affiliated with or endorsed by YouTube or Google.
