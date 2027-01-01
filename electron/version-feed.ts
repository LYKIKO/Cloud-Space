import { CancellationToken, type AppUpdater, type UpdateInfo } from 'electron-updater';
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider';
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider';

// The update endpoint belongs to the main process. Never take it from preferences or IPC.
const manifest = new URL('https://raw.githubusercontent.com/LYKIKO/version_cloudespace/refs/heads/main/version.json');
const [, owner, repo, , , branch, filename] = manifest.pathname.split('/');
const contents = new URL(`https://api.github.com/repos/${owner}/${repo}/contents/${filename}?ref=${branch}`);
const downloads = `https://github.com/${owner}/${repo}/releases/latest/download/`;

export function versionProvider(portable: boolean) {
  return class VersionProvider extends GenericProvider {
    constructor(_options: unknown, updater: AppUpdater, runtime: ProviderRuntimeOptions) {
      super({ provider: 'generic', url: downloads }, updater, runtime);
    }

    private async readManifest(url: URL, accept: string) {
      const token = new CancellationToken();
      const timeout = setTimeout(() => token.cancel(), 4000);
      try {
        return await this.httpRequest(url, { Accept: accept, 'Cache-Control': 'no-cache' }, token);
      } finally {
        clearTimeout(timeout);
      }
    }

    override async getLatestVersion(): Promise<UpdateInfo & { signature: string }> {
      // GitHub's raw CDN can lag behind a newly committed version.json.
      // Fall back only on request failures, never on invalid release metadata.
      const raw = await this.readManifest(contents, 'application/vnd.github.raw+json').catch(() => {
        const url = new URL(manifest);
        url.searchParams.set('t', Date.now().toString());
        return this.readManifest(url, 'application/json');
      });
      const data = JSON.parse(raw ?? '');
      if (typeof data?.version !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(data.version)) {
        throw new Error('Invalid release version');
      }
      // Keep a valid version visible even if the publisher omitted its artifact.
      const file = portable ? data.portable : data.installer;
      const url = typeof file?.url === 'string' ? file.url : '';
      const sha512 = typeof file?.sha512 === 'string' ? file.sha512 : '';
      return {
        version: data.version, signature: file?.signature,
        files: [{ url, size: file?.size, sha512 }],
        path: url, sha512, releaseDate: '',
      };
    }
  };
}
