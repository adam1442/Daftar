/** English strings of the in-app updater. */
export const enUpdate = {
  'update.version': 'Version {value}',
  'update.check': 'Check for updates',
  'update.checking': 'Checking…',
  'update.current': 'You have the latest version.',
  'update.available': 'Version {value} is available.',
  'update.notes': 'What’s new',
  'update.noNotes': 'No release notes.',
  'update.install': 'Update now',
  'update.install.hint':
    'Your unsaved changes are saved first. On Windows the app restarts; on Android the system asks you to confirm.',
  'update.browser': 'Download in browser',
  'update.missing':
    'The package for this device is not attached to the release yet. Try again later.',
  'update.downloading': 'Downloading…',
  'update.downloadingValue': 'Downloading… {value}',
  'update.installing': 'Installing…',
  'update.ready': 'The update is downloaded and verified.',
  'update.installNow': 'Install',
  'update.permission':
    'Allow Daftar to install apps in the screen that opened, then come back and press Install.',
  'update.toast': 'A new version of Daftar is available: {value}',
  'update.toast.view': 'View',
  'update.error.offline': 'Could not reach GitHub. Check your internet connection.',
  'update.error.rateLimit': 'GitHub request limit reached. Try again in an hour.',
  'update.error.server': 'GitHub sent an unexpected response. Try again later.',
  'update.error.network': 'The download failed. Check your connection and try again.',
  'update.error.notFound': 'The update file was not found on GitHub.',
  'update.error.checksum':
    'The downloaded file is damaged or was altered, so it was not installed.',
  'update.error.package': 'The update package is not valid, so nothing was changed.',
  'update.error.notPortable':
    'This copy is not the portable edition. Download the new version in the browser.',
  'update.error.permission':
    'Daftar cannot write to its folder. Move it to a writable folder or download manually.',
  'update.error.busy': 'An update is already in progress.',
  'update.error.unsupported': 'In-app update is not supported on this system.',
  'update.error.apply': 'Installing failed and the previous version was kept.',
  'update.error.install':
    'The system installer could not be opened. Download in the browser instead.',
  'update.error.save': 'Your changes could not be saved, so the update was not started.',
} as const;
