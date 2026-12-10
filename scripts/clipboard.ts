// Reading and clearing the clipboard, for the scripts that save secrets into .env without them
// ever being shown (db-paste-url.ts, auth-paste.ts). Works on Windows and macOS, and on Linux
// with wl-clipboard or xclip.
import { execFileSync } from 'node:child_process';

/** Runs a clipboard command and returns what it printed, without echoing it. */
function run(command: string, args: string[]): string {
	return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

/**
 * Runs a command that sets or clears the clipboard. Its output is ignored, not captured: xclip
 * and wl-copy leave a background process holding the clipboard, which would keep a captured
 * output open and make this wait forever.
 */
function runWithoutOutput(command: string, args: string[], input = ''): void {
	execFileSync(command, args, { input, stdio: ['pipe', 'ignore', 'ignore'] });
}

export function readClipboard(): string {
	if (process.platform === 'win32')
		return run('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw']);
	if (process.platform === 'darwin') return run('pbpaste', []);
	try {
		return run('wl-paste', ['--no-newline']);
	} catch {
		return run('xclip', ['-o', '-selection', 'clipboard']);
	}
}

export function clearClipboard(): void {
	if (process.platform === 'win32')
		runWithoutOutput('powershell', [
			'-NoProfile',
			'-Command',
			'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear()'
		]);
	else if (process.platform === 'darwin') runWithoutOutput('pbcopy', []);
	else {
		try {
			runWithoutOutput('wl-copy', ['--clear']);
		} catch {
			runWithoutOutput('xclip', ['-selection', 'clipboard']);
		}
	}
}

/** Puts text on the clipboard, without echoing it. */
export function writeClipboard(text: string): void {
	if (process.platform === 'win32')
		runWithoutOutput('powershell', ['-NoProfile', '-Command', '$input | Set-Clipboard'], text);
	else if (process.platform === 'darwin') runWithoutOutput('pbcopy', [], text);
	else {
		try {
			runWithoutOutput('wl-copy', [], text);
		} catch {
			runWithoutOutput('xclip', ['-selection', 'clipboard'], text);
		}
	}
}
