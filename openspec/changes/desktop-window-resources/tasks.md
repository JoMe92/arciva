## 1. Startup and shutdown
- [x] Signal readiness after the server listens and cover startup failures.
- [x] Release only the server started by this window, including on failure.

## 2. Window and idle work
- [x] Skip unused request callbacks in both shells and keep browser cache policy.
- [x] Stop periodic network checks while access is off.
- [x] Request less memory in minimized WebView2 windows without suspending scripts.
- [x] Add regression tests for both adapters, restoration and older runtimes.
- [ ] Compare the packaged windows with Edge and Chromium on the same library.
