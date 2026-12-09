# Security Notes

## onnxruntime-web
- **Version**: ^1.26.0
- **Usage**: ML inference for board recognition
- **Security**: Only loads models from local trusted paths (public/vision/), served by the app itself — no remote CDN, no transit risk
- **Risk**: Low — model files are pre-validated and served from controlled sources

## localStorage
- **Key**: chesscoach.settings.v2
- **Content**: Non-sensitive UI preferences only (no PII, no credentials)
- **Security**: No encryption needed — data is application-specific settings
- **Risk**: Low — no sensitive data stored

## Data Flow
- All user data stays in-browser
- No external API calls for game analysis
- Stockfish runs locally via WebAssembly
- No server-side data collection