# CloudSpace updates

## Startup

CloudSpace 1.1.5 opens a small **CHECKING UPDATE** window before opening local storage. It checks the repository configured in `electron/version-feed.ts`. Only the Electron main process uses this address. The URL is absent from Settings, renderer data and saved preferences. A public address embedded in a desktop app can still be read from its code.

- CloudSpace reads only the configured raw version.json URL. A newer version with mismatched files shows **UPDATE DETECTED** and the reason in Settings. Changing the version number alone invalidates both signatures. Publish the generated files together. GitHub may briefly serve the previous raw file after a commit.
- If the version is current or the server advertises an older release, CloudSpace opens normally.
- If a newer version is available, CloudSpace verifies the signed metadata, downloads the correct Windows file, and checks its SHA-512 digest. An installed copy starts the installer silently and requests a restart. A portable copy saves and opens the new executable in the same folder, leaving the previous file in place. Use the newest portable file for subsequent launches.
- If the metadata request stalls, the app stops waiting after eight seconds. A failed check, invalid signature or failed download leaves the current app usable. Retry from **Settings → Updates → Check for updates**.

Startup checks always run in packaged Windows builds. **Background updates** controls the separate six-hour check while the file browser is open. An installed copy applies background updates when you quit. A portable copy saves the new executable beside the old one.

## Publish a new release

1. Keep a private backup of `.update-keys/update-private.pem`. Never upload it to GitHub or include it in a release. The matching `electron/update-public.pem` belongs in source control. Restore the private key to the same relative path if you move the build to another computer.
2. For the next release, increase `version` in `app.config.json`, for example from 1.1.5 to 1.1.6. The build synchronizes the package and lockfile versions. The `autoUpdate` field sets the background update default for new profiles.
3. Run `build.bat` with Node.js 22.12 or later. The build generates the executables and signed update metadata locally. Test with `npm run test:win` and `npm run test:updates`. The latter intercepts the installer and portable relaunch so it does not install an update during the test.
4. In the public release repository, create a GitHub Release and mark it as the latest release. Attach the two versioned EXEs from `release`, for example `CloudSpace-Setup-1.1.5.exe` and `CloudSpace-Portable-1.1.5.exe`. Keep their filenames unchanged. Include `latest.yml` and `portable.yml` for older 1.1.0 clients.
5. Once the release is public, upload `version.json` from the same build to the root of the repository's `main` branch. There is an identical copy in `release/version.json`. Do not edit the signed version or file details. CloudSpace resolves the EXE names through [GitHub's latest release asset links](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases).

CloudSpace's update signatures authenticate downloads within the app. Windows Authenticode signing is separate and is currently unconfigured.
