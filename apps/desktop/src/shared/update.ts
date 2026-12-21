export type UpdateRelease = {
  readonly version: string;
  readonly name: string | null;
  // Markdown from the feed. The window shows it as plain text only.
  readonly notes: string | null;
  readonly pubDate: string | null;
};

// A startup check stays quiet in the window unless it finds an update. A check the user asked for
// always answers there.
export type UpdateOrigin = 'startup' | 'user';

export type UpdateFailure =
  | 'read-only-volume'
  | 'translocated'
  | 'not-writable'
  | 'network'
  | 'feed'
  | 'download'
  | 'install';

export type UpdateStatus =
  | { readonly state: 'disabled' }
  | { readonly state: 'idle' }
  | { readonly state: 'checking'; readonly origin: UpdateOrigin }
  | { readonly state: 'current'; readonly origin: UpdateOrigin; readonly version: string }
  | { readonly state: 'available'; readonly release: UpdateRelease }
  | { readonly state: 'downloading'; readonly release: UpdateRelease }
  | { readonly state: 'ready'; readonly release: UpdateRelease }
  | { readonly state: 'installing'; readonly release: UpdateRelease }
  | {
      readonly state: 'failed';
      readonly origin: UpdateOrigin;
      readonly reason: UpdateFailure;
      readonly message: string;
      readonly release: UpdateRelease | null;
    };
