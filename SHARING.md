# CloudSpace 1.1.6

## Share between computers

1. Open CloudSpace 1.1.6 or later on both Windows computers and complete setup. Connect them to the same private Wi-Fi or Ethernet network.
2. Open **Share**. Discovery is enabled by default after setup. When prompted by Windows, allow CloudSpace on private networks only.
3. Find the receiving computer under **Nearby computers**. Check its device code against the one shown on that computer. Choose **Send file** and select a file. The chooser starts in My Cloud.
4. On the other PC, open the request, check the sending computer's code and select **Accept and save**. Pick a new filename. The default destination is Downloads. You can also decline the request.
5. Keep both apps open until the transfer finishes. An unanswered offer expires after about a minute. The app handles one transfer at a time. A failed or cancelled transfer must be restarted.

Discovery announces your computer name, a temporary public certificate and a listening port. The device code is the first eight hexadecimal characters of that certificate's SHA-256 fingerprint. It changes when you restart discovery. The device name alone is not proof of identity. Compare both codes on the two screens. Only accept files you expect from someone you trust.

Turn off **Discoverable** on shared or untrusted networks. This stops discovery and incoming transfers and cancels any active transfer. The choice is saved. CloudSpace's file browser and storage API remain on loopback.

### If no computers appear

Allow several seconds for discovery. Check the private network firewall permissions on both computers. Guest Wi-Fi, client isolation, VPNs and routed networks can block discovery. The apps use IPv4 multicast on UDP port 45673 and direct TLS connections on a dynamic TCP port. No router port forwarding is needed.

## Video preview

Double-click a video to play it. Native playback supports seeking. If the decoder fails, CloudSpace tries a local FFmpeg stream automatically. For missing sound or other decoding issues, select **Playback issues? Use compatibility mode**. This stream can use additional CPU and has limited seeking. It leaves the original file unchanged. Use **Open in system player** for unsupported or damaged files.

## Verification

After running `build.bat`, run `node tests/share.cjs` to check discovery, refusal, byte integrity and collision handling. Run `node tests/media-share.mjs` for packaged playback and a transfer between two temporary profiles. Both tests use the local network. They do not require a second machine. To verify your actual network, repeat the steps above between two different PCs.
