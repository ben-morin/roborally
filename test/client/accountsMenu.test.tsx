// @vitest-environment jsdom
// The accounts widget, one test per state the logged-out panel can be in. The server seam
// (client/views/accounts/accountsApi.ts) is mocked, so what is under test is the wiring: which
// call each form makes, what it does with the answer, and what the panel then says. The wording
// is kept verbatim, so these strings are deliberately literal — a reworded message is a change
// users would notice.
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { currentToast, hideToast } from '../../client/helper/toast.ts';
import {
  previewAppearance,
  setAppearance as keepAppearance,
} from '../../client/helper/trackTheme.ts';
import { AccountsMenu } from '../../client/views/accounts/AccountsMenu.tsx';
import {
  changePassword,
  createUser,
  forgotPassword,
  isEmailAvailable,
  loginWithPassword,
  logout,
  notice,
  resendVerificationEmail,
  resetPassword,
  resetToken,
  setAppearance,
  setChatToastSeconds,
  setRobotShape,
  updateProfile,
} from '../../client/views/accounts/accountsApi.ts';
import { accountsHooks, loginAs, resetFakeCollections, setLoggingIn } from '../setup.js';

// The two ReactiveVars are mocked alongside the calls, and that is what makes the dialog
// tests readable: `get` says what the emailed link left behind, and `set` is the assertion
// that the dialog put the right thing back. Their reactivity is not under test — the
// react-meteor-data stub reads them on every render and nothing invalidates.
vi.mock('../../client/views/accounts/accountsApi.ts', () => ({
  loginWithPassword: vi.fn(),
  createUser: vi.fn(),
  forgotPassword: vi.fn(),
  logout: vi.fn(),
  isEmailAvailable: vi.fn(),
  resendVerificationEmail: vi.fn(),
  resetPassword: vi.fn(),
  changePassword: vi.fn(),
  updateProfile: vi.fn(),
  setAppearance: vi.fn(),
  setChatToastSeconds: vi.fn(),
  setRobotShape: vi.fn(),
  verifyEmail: vi.fn(),
  resetToken: { get: vi.fn(() => null), set: vi.fn() },
  notice: { get: vi.fn(() => null), set: vi.fn() },
}));

vi.mock('../../client/helper/trackTheme.ts', () => ({
  previewAppearance: vi.fn(),
  setAppearance: vi.fn(),
}));

const EMAIL = 'ben@example.com';
const PASSWORD = 'a-good-password';
const USERNAME = 'Ben';
const ACCOUNT_CREATED =
  'Account created! Please check your inbox and verify your email before logging in.';

const unverified = () => new Meteor.Error('email-not-verified', 'Email not verified');

/** Render the widget with something outside it to click, and open the panel. */
async function openPanel() {
  render(
    <div>
      <AccountsMenu />
      <button type="button">elsewhere</button>
    </div>
  );
  await userEvent.click(screen.getByRole('link', { name: 'Sign in' }));
}

/** The sign-in form, filled but not submitted. */
async function fillCredentials(email = EMAIL, password = PASSWORD) {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
}

const submitButton = () => screen.getByRole('button', { name: /Sign in|Create account|Reset/ });

/** The sign-up form, from the open panel, with every field filled. */
async function fillSignUp(username = USERNAME) {
  await userEvent.click(screen.getByRole('link', { name: 'Create account' }));
  await userEvent.type(screen.getByLabelText('Username'), username);
  await fillCredentials();
}

beforeEach(() => {
  resetFakeCollections();
  vi.mocked(loginWithPassword).mockResolvedValue(undefined);
  vi.mocked(createUser).mockResolvedValue(undefined);
  vi.mocked(forgotPassword).mockResolvedValue(undefined);
  vi.mocked(resendVerificationEmail).mockResolvedValue(undefined);
  vi.mocked(isEmailAvailable).mockResolvedValue(true);
  vi.mocked(resetPassword).mockResolvedValue(undefined);
  vi.mocked(changePassword).mockResolvedValue(undefined);
  vi.mocked(updateProfile).mockResolvedValue({ verificationSent: false });
  vi.mocked(setRobotShape).mockResolvedValue(undefined);
  vi.mocked(resetToken.get).mockReturnValue(null);
  vi.mocked(notice.get).mockReturnValue(null);
});

afterEach(() => {
  hideToast();
  cleanup();
  vi.clearAllMocks();
});

describe('AccountsMenu, logged out', () => {
  it('shows only the sign-in link until it is clicked', () => {
    render(<AccountsMenu />);

    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    // No account, no robot.
    expect(screen.queryByRole('link', { name: 'Sign in' })?.querySelector('img')).toBeNull();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('opens the panel on the sign-in form', async () => {
    await openPanel();

    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
    expect(submitButton()).toHaveTextContent('Sign in');
  });

  it('shows a spinner instead of the link while a login is in flight', () => {
    setLoggingIn(true);
    render(<AccountsMenu />);

    expect(screen.getByText('Signing in')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('AccountsMenu sign-in', () => {
  it('refuses an address with no @ without asking the server', async () => {
    await openPanel();
    await fillCredentials('ben');
    await userEvent.click(submitButton());

    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email.');
    expect(loginWithPassword).not.toHaveBeenCalled();
  });

  it('refuses a password under six characters without asking the server', async () => {
    await openPanel();
    await fillCredentials(EMAIL, '12345');
    await userEvent.click(submitButton());

    expect(screen.getByRole('alert')).toHaveTextContent('Password must be 6+ chars long.');
    expect(loginWithPassword).not.toHaveBeenCalled();
  });

  it('signs in with the address and password typed', async () => {
    await openPanel();
    await fillCredentials();
    await userEvent.click(submitButton());

    expect(loginWithPassword).toHaveBeenCalledWith(EMAIL, PASSWORD);
  });

  it('shows the reason the server gave', async () => {
    vi.mocked(loginWithPassword).mockRejectedValue(new Meteor.Error(403, 'Incorrect password'));
    await openPanel();
    await fillCredentials();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password');
  });
});

describe('AccountsMenu email verification', () => {
  // Reaches the state the Resend button belongs to: a sign-in the server refused because
  // the address has never been verified.
  async function refusedAsUnverified() {
    vi.mocked(loginWithPassword).mockRejectedValue(unverified());
    await openPanel();
    await fillCredentials();
    await userEvent.click(submitButton());
    await screen.findByRole('alert');
  }

  it('offers Resend when the address is unverified', async () => {
    await refusedAsUnverified();

    expect(screen.getByRole('alert')).toHaveTextContent('Email not verified');
    expect(screen.getByRole('button', { name: 'Resend' })).toBeInTheDocument();
  });

  it('resends the verification email to the address on screen', async () => {
    await refusedAsUnverified();
    await userEvent.click(screen.getByRole('button', { name: 'Resend' }));

    expect(resendVerificationEmail).toHaveBeenCalledWith({ email: EMAIL });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Verification email sent! Check your inbox.'
    );
  });

  it('keeps the button when Resend has no address to send to', async () => {
    await refusedAsUnverified();
    await userEvent.clear(screen.getByLabelText('Email'));
    await userEvent.click(screen.getByRole('button', { name: 'Resend' }));

    expect(resendVerificationEmail).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your email address.');
    expect(screen.getByRole('button', { name: 'Resend' })).toBeInTheDocument();
  });
});

describe('AccountsMenu sign-up', () => {
  it('keeps the typed address on the way to Create account', async () => {
    await openPanel();
    await fillCredentials();
    await userEvent.click(screen.getByRole('link', { name: 'Create account' }));

    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
    expect(submitButton()).toHaveTextContent('Create account');
  });

  it('asks for a username on sign-up only', async () => {
    await openPanel();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Create account' }));
    expect(screen.getByLabelText('Username')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Username')).toHaveAttribute('maxlength', '20');

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });

  it('creates the account the form describes, with the chosen username', async () => {
    await openPanel();
    await fillSignUp();
    await userEvent.click(submitButton());

    expect(createUser).toHaveBeenCalledWith(EMAIL, PASSWORD, USERNAME);
  });

  it('stops a username of the wrong shape before the round trip', async () => {
    await openPanel();
    await fillSignUp('ab');
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Username must be 3-20 chars long.');
    expect(createUser).not.toHaveBeenCalled();
  });

  it("shows the server's refusal of a taken username", async () => {
    vi.mocked(createUser).mockRejectedValue(new Meteor.Error(409, 'That username is taken.'));
    await openPanel();
    await fillSignUp();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('That username is taken.');
    expect(submitButton()).toHaveTextContent('Create account');
  });

  it('lands back on sign-in with the account-created notice and no password', async () => {
    vi.mocked(createUser).mockRejectedValue(unverified());
    await openPanel();
    await fillSignUp();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(ACCOUNT_CREATED);
    expect(submitButton()).toHaveTextContent('Sign in');
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Resend' })).toBeInTheDocument();
  });

  it('shows the reason for any other sign-up failure', async () => {
    vi.mocked(createUser).mockRejectedValue(new Meteor.Error(403, 'Email already exists.'));
    await openPanel();
    await fillSignUp();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Email already exists.');
    expect(submitButton()).toHaveTextContent('Create account');
  });
});

describe('AccountsMenu forgot password', () => {
  async function forgotForm() {
    await openPanel();
    await fillCredentials();
    await userEvent.click(screen.getByRole('link', { name: 'Forgot password' }));
  }

  it('asks for the address alone, prefilled from the sign-in form', async () => {
    await forgotForm();

    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(submitButton()).toHaveTextContent('Reset password');
  });

  it('says so when the deployment cannot send mail', async () => {
    vi.mocked(isEmailAvailable).mockResolvedValue(false);
    await forgotForm();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Password reset is unavailable.');
    expect(forgotPassword).not.toHaveBeenCalled();
  });

  it('sends the reset email and returns to sign-in', async () => {
    await forgotForm();
    await userEvent.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Email sent.');
    expect(forgotPassword).toHaveBeenCalledWith(EMAIL);
    expect(submitButton()).toHaveTextContent('Sign in');
  });
});

describe('AccountsMenu dismissal', () => {
  it('closes on Escape', async () => {
    await openPanel();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('closes on a click outside the panel', async () => {
    await openPanel();
    await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));

    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('stays open while the panel itself is being used', async () => {
    await openPanel();
    await userEvent.click(screen.getByLabelText('Email'));

    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });
});

describe('AccountsMenu, logged in', () => {
  // The display name is what the rest of the app uses (both/permissions.ts), not the
  // address: profile.name when the server stored one, the local part otherwise.
  async function signedIn(user: Partial<Meteor.User> = { profile: { name: 'ben' } }) {
    await loginAs(user);
    render(<AccountsMenu />);
  }

  it('shows the display name in place of the sign-in link', async () => {
    await signedIn();

    const link = screen.getByRole('link', { name: 'ben' });
    expect(link).toHaveAttribute('id', 'login-name-link');
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it.each([
    ['its chosen shape', { name: 'ben', robotShape: 'rover' }, '/robots/rover/robot_4.svg'],
    ['Plow with no choice', { name: 'ben' }, '/robots/plow/robot_4.svg'],
    [
      'Plow for a shape this release does not know',
      { name: 'ben', robotShape: 'tank' },
      '/robots/plow/robot_4.svg',
    ],
  ])('draws the White robot in %s inside the link, left of the name', async (_, profile, src) => {
    await signedIn({ profile });

    // Decorative, so the link is still named by the username alone.
    const link = screen.getByRole('link', { name: 'ben' });
    const picture = link.querySelector('img');
    expect(picture).toHaveAttribute('src', src);
    expect(picture).toHaveAttribute('alt', '');
    expect(picture).toHaveAttribute('draggable', 'false');
    expect(link.firstChild).toBe(picture);
  });

  it('opens the menu after a click on the robot, as on the name', async () => {
    await signedIn();

    // The picture is in the link, so the query cannot miss it.
    await userEvent.click(screen.getByRole('link', { name: 'ben' }).querySelector('img')!);

    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeVisible();
  });

  it('falls back to the local part of the address with no stored name', async () => {
    await signedIn({ emails: [{ address: 'Ben@Example.com', verified: true }] });

    expect(screen.getByRole('link', { name: 'ben' })).toBeInTheDocument();
  });

  it('opens the user menu rather than the sign-in form', async () => {
    await signedIn();
    await userEvent.click(screen.getByRole('link', { name: 'ben' }));

    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Account settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('shows the running version under the sign-out button', async () => {
    const saved = Meteor.settings.public;
    Meteor.settings.public = { appVersion: '3.5.0-1' };
    try {
      await signedIn();
      await userEvent.click(screen.getByRole('link', { name: 'ben' }));

      expect(screen.getByText('Version 3.5.0-1')).toHaveClass('text-muted');
    } finally {
      Meteor.settings.public = saved;
    }
  });

  it('signs out', async () => {
    await signedIn();
    await userEvent.click(screen.getByRole('link', { name: 'ben' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(logout).toHaveBeenCalled();
  });
});

describe('AccountsMenu account settings', () => {
  const VERIFY = 'Check your inbox to verify your new email before you sign in again.';

  async function accountForm(name = 'ben') {
    await loginAs({ profile: { name }, emails: [{ address: 'ben@example.com', verified: true }] });
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('link', { name }));
    await userEvent.click(screen.getByRole('button', { name: 'Account settings' }));
  }
  const fill = async ({ email = '', next = '', current = '' }) => {
    if (email) {
      await userEvent.clear(screen.getByLabelText('Email'));
      await userEvent.type(screen.getByLabelText('Email'), email);
    }
    if (next) await userEvent.type(screen.getByLabelText('New password'), next);
    if (current) await userEvent.type(screen.getByLabelText('Current password'), current);
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save account' }));
  const expectSaved = async () => {
    await vi.waitFor(() => expect(currentToast()?.text).toBe('Account saved'));
    expect(screen.queryByRole('button', { name: 'Save account' })).toBeNull();
  };

  it('opens on the current email, with both password fields empty', async () => {
    await accountForm();
    expect(screen.getByLabelText('Email')).toHaveValue('ben@example.com');
    for (const label of ['New password', 'Current password']) {
      expect(screen.getByLabelText(label)).toHaveValue('');
      expect(screen.getByLabelText(label)).toHaveAttribute('type', 'password');
    }
  });

  it.each([
    ['an email with no @', { email: 'benjamin', current: 'secret1' }, 'Invalid email.'],
    [
      'a short new password',
      { next: '12345', current: 'secret1' },
      'Password must be 6+ chars long.',
    ],
    [
      'a new email with no current password',
      { email: 'benjamin@example.com' },
      'Type your current password to save.',
    ],
    [
      'a new password with no current one',
      { next: 'new-password' },
      'Type your current password to save.',
    ],
  ])('stops before the round trip: %s', async (_, fields, message) => {
    await accountForm();
    await fill(fields);
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(updateProfile).not.toHaveBeenCalled();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing typed', {}],
    ['only the current password', { current: 'secret1' }],
    ['the same email in capitals', { email: 'BEN@example.com' }],
  ])('says that nothing changed, and keeps the form, on a save with %s', async (_, fields) => {
    await accountForm();
    await fill(fields);
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Nothing changed\.$/);
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('saves a new password alone', async () => {
    await accountForm();
    await fill({ next: 'new-password', current: 'secret1' });
    await save();
    await expectSaved();
    expect(changePassword).toHaveBeenCalledWith('secret1', 'new-password');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  // The server does not check an unchanged name, so one from before today's rule goes through.
  it('saves a new email alone, with the name as it is', async () => {
    await accountForm('be');
    await fill({ email: 'benjamin@example.com', current: 'secret1' });
    await save();
    await expectSaved();
    expect(updateProfile).toHaveBeenCalledWith({
      name: 'be',
      email: 'benjamin@example.com',
      password: 'secret1',
    });
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('saves both, the email first, and tells the user to verify it', async () => {
    vi.mocked(updateProfile).mockResolvedValue({ verificationSent: true });
    await accountForm();
    await fill({ email: 'benjamin@example.com', next: 'new-password', current: 'secret1' });
    await save();

    expect(await screen.findByRole('alert')).toHaveTextContent(`Account saved. ${VERIFY}`);
    expect(changePassword).toHaveBeenCalledWith('secret1', 'new-password');
    const [emailCall] = vi.mocked(updateProfile).mock.invocationCallOrder;
    const [passwordCall] = vi.mocked(changePassword).mock.invocationCallOrder;
    expect(emailCall).toBeLessThan(passwordCall);
    expect(currentToast()).toBeNull();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('leaves the password alone when the email is refused, and keeps the form', async () => {
    vi.mocked(updateProfile).mockRejectedValue(new Meteor.Error(403, 'Incorrect password'));
    await accountForm();
    await fill({ email: 'benjamin@example.com', next: 'new-password', current: 'wrong-one' });
    await save();

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Incorrect password\.$/);
    expect(changePassword).not.toHaveBeenCalled();
    expect(screen.getByLabelText('New password')).toHaveValue('new-password');
  });

  it("shows the server's refusal of the password alone", async () => {
    vi.mocked(changePassword).mockRejectedValue(new Meteor.Error(403, 'Incorrect password'));
    await accountForm();
    await fill({ next: 'new-password', current: 'wrong-one' });
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Incorrect password\.$/);
  });

  it.each([
    [false, 'Your new email is saved. Your password did not change: Too bad.'],
    [true, `Your new email is saved. ${VERIFY} Your password did not change: Too bad.`],
  ])('says so when only the email was saved (to verify: %s)', async (verificationSent, message) => {
    vi.mocked(updateProfile).mockResolvedValue({ verificationSent });
    vi.mocked(changePassword).mockRejectedValue(new Meteor.Error(400, 'Too bad.'));
    await accountForm();
    await fill({ email: 'benjamin@example.com', next: 'new-password', current: 'secret1' });
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(currentToast()).toBeNull();
  });

  it('goes back to the menu on Cancel', async () => {
    await accountForm();
    await fill({ email: 'benjamin@example.com' });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Account settings' })).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

/** The panel is gone, and a toast says why. */
async function expectSavedToast() {
  await vi.waitFor(() => expect(currentToast()?.text).toBe('Profile saved'));
  expect(screen.queryByRole('button', { name: 'Save profile' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
}

describe('AccountsMenu edit profile', () => {
  const BEN = {
    profile: { name: 'ben' },
    emails: [{ address: 'ben@example.com', verified: true }],
  };

  async function profileForm(user: Partial<Meteor.User> = BEN) {
    await loginAs(user);
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('link', { name: user.profile?.name ?? 'ben' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  }

  const retype = async (label: string, value: string) => {
    await userEvent.clear(screen.getByLabelText(label));
    if (value) await userEvent.type(screen.getByLabelText(label), value);
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

  it('opens on the current username, with nothing that needs a password', async () => {
    await profileForm();

    expect(screen.getByLabelText('Username')).toHaveValue('ben');
    expect(screen.getByLabelText('Username')).toHaveAttribute('maxlength', '20');
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('saves a rename and says so', async () => {
    await profileForm();
    await retype('Username', 'Benjamin');
    await save();

    expect(updateProfile).toHaveBeenCalledWith({
      name: 'Benjamin',
      email: 'ben@example.com',
      password: '',
    });
    await expectSavedToast();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });

  it('stops a bad new username before the round trip', async () => {
    await profileForm();
    await retype('Username', 'ab');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('Username must be 3-20 chars long.');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("shows the server's refusal and keeps the form", async () => {
    vi.mocked(updateProfile).mockRejectedValue(new Meteor.Error(409, 'That username is taken.'));
    await profileForm();
    await retype('Username', 'Ann');
    await save();

    expect(await screen.findByRole('alert')).toHaveTextContent('That username is taken.');
    expect(screen.getByLabelText('Username')).toHaveValue('Ann');
  });

  it('goes back to the menu on Cancel', async () => {
    await profileForm();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe('AccountsMenu edit profile, your robot', () => {
  const BEN = {
    profile: { name: 'ben' },
    emails: [{ address: 'ben@example.com', verified: true }],
  };

  async function profileForm(robotShape?: string) {
    await loginAs({ ...BEN, profile: { ...BEN.profile, robotShape } });
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('link', { name: 'ben' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  }

  const group = () => screen.getByRole('radiogroup', { name: 'Your robot' });
  const shape = (name: string) => within(group()).getByRole('radio', { name });
  const checked = () =>
    within(group())
      .getAllByRole('radio')
      .filter((r) => r.getAttribute('aria-checked') === 'true')
      .map((r) => r.textContent);
  const rename = async (value: string) => {
    await userEvent.clear(screen.getByLabelText('Username'));
    await userEvent.type(screen.getByLabelText('Username'), value);
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

  it('offers the four shapes under Username, the stored one checked', async () => {
    await profileForm('drop');

    expect(
      within(group())
        .getAllByRole('radio')
        .map((r) => r.textContent)
    ).toEqual(['Plow', 'Dart', 'Drop', 'Rover']);
    expect(checked()).toEqual(['Drop']);
    for (const picture of group().querySelectorAll('img')) {
      expect(picture).toHaveAttribute('alt', '');
      expect(picture).toHaveAttribute('draggable', 'false');
    }
    expect(shape('Drop').querySelector('img')).toHaveAttribute('src', '/robots/drop/robot_4.svg');
    const follows = (a: Element, b: Element) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByLabelText('Username'), group())).toBe(true);
    expect(follows(group(), screen.getByRole('button', { name: 'Save profile' }))).toBe(true);
  });

  it.each([
    ['no shape', undefined],
    ['a shape this release does not know', 'tank'],
  ])('checks Plow for an account with %s', async (_, stored) => {
    await profileForm(stored);

    expect(checked()).toEqual(['Plow']);
  });

  it('moves the check with the arrow keys, without a round trip', async () => {
    await profileForm('rover');
    shape('Rover').focus();

    await userEvent.keyboard('{ArrowRight}');
    expect(shape('Plow')).toHaveFocus();
    expect(checked()).toEqual(['Plow']);

    await userEvent.keyboard('{ArrowLeft}');
    expect(shape('Rover')).toHaveFocus();
    expect(checked()).toEqual(['Rover']);
    expect(setRobotShape).not.toHaveBeenCalled();
  });

  // A shape alone must not spend updateProfile's rate limit, and an unchanged shape costs
  // nothing either; every combination still ends on the one line.
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])('saves with a new name %s and a new shape %s', async (newName, newShape) => {
    await profileForm('dart');
    if (newName) await rename('Benjamin');
    if (newShape) await userEvent.click(shape('Rover'));
    await save();

    await expectSavedToast();
    expect(screen.queryByRole('radiogroup', { name: 'Your robot' })).not.toBeInTheDocument();
    if (newName) {
      expect(updateProfile).toHaveBeenCalledWith({
        name: 'Benjamin',
        email: 'ben@example.com',
        password: '',
      });
    } else {
      expect(updateProfile).not.toHaveBeenCalled();
    }
    if (newShape) {
      expect(setRobotShape).toHaveBeenCalledWith({ shape: 'rover' });
    } else {
      expect(setRobotShape).not.toHaveBeenCalled();
    }
    if (newName && newShape) {
      const [profileCall] = vi.mocked(updateProfile).mock.invocationCallOrder;
      const [shapeCall] = vi.mocked(setRobotShape).mock.invocationCallOrder;
      expect(profileCall).toBeLessThan(shapeCall);
    }
  });

  it.each([
    ['no shape', undefined],
    ['a shape this release does not know', 'tank'],
  ])('counts Plow as unchanged for an account with %s', async (_, stored) => {
    await profileForm(stored);
    await userEvent.click(shape('Drop'));
    await userEvent.click(shape('Plow'));
    await save();

    await expectSavedToast();
    expect(setRobotShape).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('saves Plow over a stored shape', async () => {
    await profileForm('drop');
    await userEvent.click(shape('Plow'));
    await save();

    await vi.waitFor(() => expect(setRobotShape).toHaveBeenCalledWith({ shape: 'plow' }));
    await expectSavedToast();
  });

  it("shows setRobotShape's refusal and keeps the form and the pick", async () => {
    vi.mocked(setRobotShape).mockRejectedValue(new Meteor.Error(400, 'Unknown robot shape.'));
    await profileForm();
    await userEvent.click(shape('Rover'));
    await save();

    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown robot shape.');
    expect(checked()).toEqual(['Rover']);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('sends no shape when updateProfile refuses, and keeps the form', async () => {
    vi.mocked(updateProfile).mockRejectedValue(new Meteor.Error(409, 'That username is taken.'));
    await profileForm();
    await rename('Ann');
    await userEvent.click(shape('Dart'));
    await save();

    expect(await screen.findByRole('alert')).toHaveTextContent('That username is taken.');
    expect(setRobotShape).not.toHaveBeenCalled();
    expect(checked()).toEqual(['Dart']);
  });

  it('sends no shape when the form stops before the round trip', async () => {
    await profileForm();
    await rename('ab');
    await userEvent.click(shape('Dart'));
    await save();

    expect(screen.getByRole('alert')).toHaveTextContent('Username must be 3-20 chars long.');
    expect(setRobotShape).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('drops the pick on Cancel', async () => {
    await profileForm('dart');
    await userEvent.click(shape('Rover'));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(setRobotShape).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect(checked()).toEqual(['Dart']);
  });
});

describe('ResetPasswordDialog', () => {
  let done: Mock<() => void>;

  beforeEach(() => {
    done = vi.fn<() => void>();
    vi.mocked(resetToken.get).mockReturnValue({ token: 'reset-token', done });
  });

  it('asks for a new password as soon as the link is followed', () => {
    render(<AccountsMenu />);

    expect(screen.getByRole('dialog', { name: 'Reset password' })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password');
  });

  it('refuses a short password without spending the token', async () => {
    render(<AccountsMenu />);
    await userEvent.type(screen.getByLabelText('New password'), '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Password must be 6+ chars long.');
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('resets the password, releases the token and raises the notice', async () => {
    render(<AccountsMenu />);
    await userEvent.type(screen.getByLabelText('New password'), 'new-password');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));

    expect(resetPassword).toHaveBeenCalledWith('reset-token', 'new-password');
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(resetToken.set).toHaveBeenCalledWith(null);
    expect(notice.set).toHaveBeenCalledWith({ kind: 'reset' });
  });

  it('shows the reason the server gave and keeps the dialog', async () => {
    vi.mocked(resetPassword).mockRejectedValue(new Meteor.Error(403, 'Token expired'));
    render(<AccountsMenu />);
    await userEvent.type(screen.getByLabelText('New password'), 'new-password');
    await userEvent.click(screen.getByRole('button', { name: 'Set password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Token expired');
    expect(notice.set).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
  });

  it('releases the token when the dialog is closed unused', async () => {
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(done).toHaveBeenCalled();
    expect(resetToken.set).toHaveBeenCalledWith(null);
    expect(resetPassword).not.toHaveBeenCalled();
  });
});

describe('NoticeDialog', () => {
  it.each([
    ['verified' as const, 'Email verified'],
    ['reset' as const, 'Password reset'],
  ])('names who the %s link logged in', async (kind, heading) => {
    await loginAs({ profile: { name: 'ben' } });
    vi.mocked(notice.get).mockReturnValue({ kind });
    render(<AccountsMenu />);

    const dialog = screen.getByRole('dialog', { name: heading });
    expect(dialog).toHaveTextContent(heading);
    expect(dialog).toHaveTextContent('You are now logged in as: ben');
  });

  it('shows what went wrong instead', () => {
    vi.mocked(notice.get).mockReturnValue({ kind: 'error', message: 'Verify link expired' });
    render(<AccountsMenu />);

    expect(screen.getByRole('alert')).toHaveTextContent('Verify link expired');
  });

  it('clears the notice on Dismiss', async () => {
    vi.mocked(notice.get).mockReturnValue({ kind: 'verified' });
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(notice.set).toHaveBeenCalledWith(null);
  });
});

// The one test that loads the real module: the registrations are its whole point, and a
// mock would prove nothing about them.
describe('accountsApi link registration', () => {
  it('registers both URL-token callbacks as it loads', async () => {
    const api = await vi.importActual<typeof import('../../client/views/accounts/accountsApi.ts')>(
      '../../client/views/accounts/accountsApi.ts'
    );
    const hooks = accountsHooks();

    expect(hooks.resetPasswordLink).toHaveLength(1);
    expect(hooks.emailVerificationLink).toHaveLength(1);

    // And the reset one really does park the token where the dialog reads it.
    const done = vi.fn<() => void>();
    hooks.resetPasswordLink[0]('url-token', done);
    expect(api.resetToken.get()).toEqual({ token: 'url-token', done });
  });
});

describe('AccountsMenu edit profile, chat pop-ups', () => {
  async function profileForm(chatToastSeconds?: number) {
    await loginAs({
      profile: { name: 'ben' },
      emails: [{ address: 'ben@example.com', verified: true }],
      chatToastSeconds,
    });
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('link', { name: 'ben' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  }
  const group = () => screen.getByRole('radiogroup', { name: 'Chat pop-ups' });
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

  it.each([
    [undefined, '6s'],
    [5, '6s'],
    [0, 'Off'],
    [2, '2s'],
  ])('with %s stored, checks %s', async (stored, label) => {
    await profileForm(stored);
    expect(
      within(group())
        .getAllByRole('radio')
        .map((r) => r.textContent)
    ).toEqual(['Off', '2s', '4s', '6s']);
    expect(within(group()).getByRole('radio', { checked: true })).toHaveTextContent(label);
  });

  it('explains itself and the robot in a tooltip', async () => {
    await profileForm();
    expect(screen.getByTitle(/^How long a new message shows/)).toContainElement(group());
    expect(screen.getByTitle('For games with Robots set to Player profile.')).toContainElement(
      screen.getByRole('radiogroup', { name: 'Your robot' })
    );
  });

  it('saves a new time alone', async () => {
    await profileForm();
    await userEvent.click(within(group()).getByRole('radio', { name: 'Off' }));
    await save();

    await expectSavedToast();
    expect(setChatToastSeconds).toHaveBeenCalledWith({ seconds: 0 });
    expect(setRobotShape).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('sends nothing for the time it has', async () => {
    await profileForm();
    await save();
    await expectSavedToast();
    expect(setChatToastSeconds).not.toHaveBeenCalled();
  });

  it('shows a refusal, and keeps the form and the pick', async () => {
    vi.mocked(setChatToastSeconds).mockRejectedValue(new Meteor.Error(400, 'No.'));
    await profileForm();
    await userEvent.click(within(group()).getByRole('radio', { name: '2s' }));
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('No.');
    expect(within(group()).getByRole('radio', { checked: true })).toHaveTextContent('2s');
  });
});

describe('AccountsMenu edit profile, appearance', () => {
  async function profileForm(appearance?: string) {
    await loginAs({
      profile: { name: 'ben' },
      emails: [{ address: 'ben@example.com', verified: true }],
      appearance,
    });
    render(<AccountsMenu />);
    await userEvent.click(screen.getByRole('link', { name: 'ben' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  }
  const group = () => screen.getByRole('radiogroup', { name: 'Appearance' });
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

  it.each([
    [undefined, 'Auto'],
    ['blue', 'Auto'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ])('with %s stored, checks %s', async (stored, label) => {
    await profileForm(stored);
    expect(
      within(group())
        .getAllByRole('radio')
        .map((r) => r.textContent)
    ).toEqual(['Auto', 'Light', 'Dark']);
    expect(within(group()).getByRole('radio', { checked: true })).toHaveTextContent(label);
  });

  it('saves a new look alone', async () => {
    await profileForm();
    await userEvent.click(within(group()).getByRole('radio', { name: 'Dark' }));
    await save();

    await expectSavedToast();
    expect(setAppearance).toHaveBeenCalledWith({ appearance: 'dark' });
    expect(setChatToastSeconds).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  const pick = (name: string) => userEvent.click(within(group()).getByRole('radio', { name }));

  it('shows a pick at once, and sends nothing before Save', async () => {
    await profileForm('light');
    await pick('Dark');
    expect(previewAppearance).toHaveBeenLastCalledWith('dark');
    await pick('Auto');
    expect(previewAppearance).toHaveBeenLastCalledWith('auto');
    expect(setAppearance).not.toHaveBeenCalled();
    expect(keepAppearance).not.toHaveBeenCalled();
  });

  it.each([
    ['Cancel', () => userEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['a click outside', () => userEvent.click(document.body)],
  ])('drops the pick on %s', async (_, leave) => {
    await profileForm('light');
    await pick('Dark');
    await leave();
    expect(screen.queryByRole('radiogroup', { name: 'Appearance' })).toBeNull();
    expect(previewAppearance).toHaveBeenLastCalledWith(null);
    expect(keepAppearance).not.toHaveBeenCalled();
  });

  it('does not undo a look saved elsewhere while the form was open', async () => {
    await profileForm('light');
    await Meteor.users.updateAsync(Meteor.userId()!, { $set: { appearance: 'dark' } }); // Signed in just above.
    await userEvent.type(screen.getByLabelText('Username'), 'x');
    expect(within(group()).getByRole('radio', { name: 'Dark' })).toBeChecked();
    await save();
    await expectSavedToast();
    expect(setAppearance).not.toHaveBeenCalled();
    expect(previewAppearance).not.toHaveBeenCalledWith('light');
  });

  it('keeps the saved look before the preview ends', async () => {
    await profileForm('light');
    await pick('Dark');
    await save();
    await expectSavedToast();
    expect(keepAppearance).toHaveBeenCalledExactlyOnceWith('dark');
    expect(previewAppearance).toHaveBeenLastCalledWith(null);
    const [kept] = vi.mocked(keepAppearance).mock.invocationCallOrder;
    expect(kept).toBeLessThan(vi.mocked(previewAppearance).mock.invocationCallOrder.at(-1)!);
  });

  it('keeps showing the pick, unsaved, when the server refuses it', async () => {
    vi.mocked(setAppearance).mockRejectedValueOnce(new Meteor.Error(400, 'No.'));
    await profileForm('light');
    await pick('Dark');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('No.');
    expect(previewAppearance).toHaveBeenLastCalledWith('dark');
    expect(keepAppearance).not.toHaveBeenCalled();
  });

  it('sends nothing for the look it has', async () => {
    await profileForm('dark');
    await save();
    await expectSavedToast();
    expect(setAppearance).not.toHaveBeenCalled();
  });
});
