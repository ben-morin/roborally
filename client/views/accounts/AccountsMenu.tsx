// The navbar's accounts widget: the "Sign in" link or the display name, the panel that drops
// out of it, and the two dialogs the emailed links raise. Users know the messages, so keep
// their wording verbatim.
//
// The panel is opened by React state and dismissed by hand (outside click, Escape); the
// dialogs are fixed overlays of the panel's own making.
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import type { Dispatch, ReactNode } from 'react';
import { useTracker } from 'meteor/react-meteor-data';
import {
  describeError,
  initialPanel,
  panelReducer,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../../lib/accounts.ts';
import type { Panel, PanelAction } from '../../lib/accounts.ts';
import { showToast } from '../../helper/toast.ts';
import { previewAppearance, setAppearance as keepAppearance } from '../../helper/trackTheme.ts';
import { APPEARANCES, appearanceFor } from '../../../both/appearance.ts';
import type { Appearance } from '../../../both/appearance.ts';
import { CHAT_TOAST_CHOICES, chatToastSecondsFor } from '../../../both/chatToasts.ts';
import { NAME_MAX } from '../../../both/displayName.ts';
import { getUsername } from '../../../both/permissions.ts';
import { DEFAULT_SHAPE, isRobotShape } from '../../../both/robotShapes.ts';
import type { RobotShape } from '../../../both/robotShapes.ts';
import { RadioGroup } from '../game/RadioGroup.tsx';
import { RobotShapeGroup, ShapePicture } from '../game/RobotShapeGroup.tsx';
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
} from './accountsApi.ts';
import type { Notice, ResetRequest } from './accountsApi.ts';

const ACCOUNT_CREATED =
  'Account created! Please check your inbox and verify your email before logging in.';
const VERIFY_NEW_EMAIL = 'Check your inbox to verify your new email before you sign in again.';
const NEEDS_PASSWORD = 'Type your current password to save.';

// The panel sits in the navbar's uppercase display-font list, so it resets all of that.
// It scrolls by itself: the navbar is fixed, so the page cannot bring a cut-off end into view.
const PANEL =
  'absolute top-[calc(100%+10px)] right-0 z-20 max-h-[calc(100dvh-70px)] w-[320px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-panel border border-line bg-navy-deep p-5 text-left font-sans text-base font-normal tracking-normal normal-case shadow-[0_24px_60px_-24px_rgba(0,0,0,.7)]';
const LABEL = 'mb-2 block text-xs font-semibold tracking-[.08em] text-muted uppercase';
// 16px letters on a phone: iOS zooms the page into a field with smaller ones.
const INPUT =
  'block h-9 w-full rounded-control border border-white/16 bg-raised px-2.5 text-sm text-white placeholder:text-muted/50 focus:border-teal max-md:text-base';
const TOAST_TRACK = 'grid w-full grid-cols-4 gap-1 rounded-full bg-raised p-1';
const TOAST_RADIOS = CHAT_TOAST_CHOICES.map((seconds) => ({
  label: seconds === 0 ? 'Off' : `${seconds}s`,
}));
const LOOK_TRACK = 'grid w-full grid-cols-3 gap-1 rounded-full bg-raised p-1';
const LOOK_NAMES = { auto: 'Auto', light: 'Light', dark: 'Dark' };
const LOOK_RADIOS = APPEARANCES.map((appearance) => ({ label: LOOK_NAMES[appearance] }));
const VERSION = 'mt-3 mb-0 text-center text-xs text-muted';
const BTN =
  'inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-control px-3 text-sm font-semibold';
const PRIMARY = `${BTN} border-0 bg-brand text-white hover:bg-[color-mix(in_srgb,var(--color-brand)_88%,white)]`;
const GHOST = `${BTN} border border-white/22 bg-transparent text-white hover:border-white/40 hover:bg-raised`;
// The same row as the navbar's Games and Ranking links; the journey pins its 40px height.
const TOGGLE =
  'inline-flex h-10 max-w-full items-center rounded-control px-3 font-display text-sm font-bold tracking-[.08em] uppercase no-underline max-md:px-1.5 max-md:text-xs max-md:tracking-[.04em]';
const FOOTNOTE =
  'text-xs font-bold tracking-[.04em] text-teal uppercase whitespace-nowrap hover:text-white';
// Same reset as the panel: a dialog is rendered from inside the navbar item too.
const DIALOG =
  'w-[480px] max-w-[calc(100%-32px)] rounded-panel border border-line bg-navy-deep p-6 text-left font-sans text-base leading-normal font-normal tracking-normal normal-case shadow-[0_24px_60px_-24px_rgba(0,0,0,.8)]';

interface PanelProps {
  panel: Panel;
  dispatch: Dispatch<PanelAction>;
}

// Above the buttons and centred. Every panel state renders it in that one spot rather than the
// container doing it once. Balanced, so a long message never ends on a line of one word.
function Messages({ panel }: { panel: Panel }) {
  if (!panel.error && !panel.info) return null;
  return (
    <div
      role="alert"
      className={`mt-3 text-center text-sm text-balance ${panel.error ? 'text-error' : 'text-teal'}`}
    >
      {panel.error ?? panel.info}
    </div>
  );
}

function SignInPanel({ panel, dispatch }: PanelProps) {
  // Here rather than in the fields, so the address survives a switch between sign-in,
  // sign-up and forgot-password — which is what the package's Tracker.flush()-and-copy
  // dance existed to do.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');

  const signIn = async () => {
    const invalid = validateEmail(email) ?? validatePassword(password);
    if (invalid) {
      dispatch({ type: 'error', message: invalid });
      return;
    }
    try {
      await loginWithPassword(email, password);
    } catch (error) {
      dispatch({ type: 'error', ...describeError(error) });
    }
  };

  const signUp = async () => {
    // In the order the fields are on screen. Only the server can say a name is taken; that
    // refusal comes back as any other sign-up error does.
    const invalid =
      validateUsername(username) ?? validateEmail(email) ?? validatePassword(password);
    if (invalid) {
      dispatch({ type: 'error', message: invalid });
      return;
    }
    try {
      await createUser(email, password, username);
    } catch (error) {
      const described = describeError(error);
      if (!described.needsEmailVerification) {
        dispatch({ type: 'error', ...described });
        return;
      }
      // The account exists; the server refused the automatic login because the address is
      // unverified. Back to the sign-in form with the address kept, the password dropped
      // and the Resend button on screen.
      setPassword('');
      dispatch({ type: 'mode', mode: 'signIn' });
      dispatch({ type: 'info', message: ACCOUNT_CREATED, needsEmailVerification: true });
    }
  };

  const forgot = async () => {
    try {
      // Availability first, as the package did: a deployment with no mail transport
      // cannot send the link whatever the address says.
      if (!(await isEmailAvailable())) {
        dispatch({ type: 'error', message: 'Password reset is unavailable.' });
        return;
      }
      const invalid = validateEmail(email);
      if (invalid) {
        dispatch({ type: 'error', message: invalid });
        return;
      }
      await forgotPassword(email);
      dispatch({ type: 'mode', mode: 'signIn' });
      dispatch({ type: 'info', message: 'Email sent.' });
    } catch (error) {
      dispatch({ type: 'error', ...describeError(error) });
    }
  };

  const resend = async () => {
    if (!email.trim()) {
      dispatch({ type: 'error', message: 'Please enter your email address.' });
      return;
    }
    try {
      await resendVerificationEmail({ email });
      dispatch({ type: 'info', message: 'Verification email sent! Check your inbox.' });
    } catch (error) {
      // The message only, so the button survives its own failure: a Resend that could not
      // be sent is the moment the user most needs the button still there.
      dispatch({ type: 'error', message: describeError(error).message });
    }
  };

  const isSignUp = panel.mode === 'signUp';
  const isForgot = panel.mode === 'forgot';
  const submit = isForgot ? forgot : isSignUp ? signUp : signIn;

  return (
    // noValidate because the panel shows its own messages: native constraint validation
    // would refuse the submit before `validateEmail` ever ran, and say something else.
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {isSignUp && (
        <div className="mb-3">
          <label className={LABEL} htmlFor="login-username">
            Username
          </label>
          <input
            id="login-username"
            className={INPUT}
            type="text"
            autoComplete="username"
            maxLength={NAME_MAX}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </div>
      )}
      <div className="mb-3">
        <label className={LABEL} htmlFor="login-email">
          Email
        </label>
        <input
          id="login-email"
          className={INPUT}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      {!isForgot && (
        <div className="mb-3">
          <label className={LABEL} htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            className={INPUT}
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
      )}

      <Messages panel={panel} />

      {panel.needsEmailVerification && (
        <button type="button" className={`${GHOST} mt-3`} onClick={() => void resend()}>
          Resend
        </button>
      )}

      <button id="login-buttons-password" type="submit" className={`${PRIMARY} mt-3`}>
        {isSignUp ? 'Create account' : isForgot ? 'Reset password' : 'Sign in'}
      </button>

      {panel.mode === 'signIn' && (
        <div className="mt-[14px] flex justify-between">
          <a
            href="#"
            className={FOOTNOTE}
            onClick={(event) => {
              event.preventDefault();
              dispatch({ type: 'mode', mode: 'forgot' });
            }}
          >
            Forgot password
          </a>
          <a
            id="signup-link"
            href="#"
            className={FOOTNOTE}
            onClick={(event) => {
              event.preventDefault();
              dispatch({ type: 'mode', mode: 'signUp' });
            }}
          >
            Create account
          </a>
        </div>
      )}
      {panel.mode !== 'signIn' && (
        <button
          type="button"
          className={`${GHOST} mt-2`}
          onClick={() => dispatch({ type: 'mode', mode: 'signIn' })}
        >
          Cancel
        </button>
      )}
    </form>
  );
}

// Edit profile: who the player is in a game, and how the site looks to them. Nothing here needs
// the password; what does is in Account settings.
function EditProfileForm({ panel, dispatch }: PanelProps) {
  const user = useTracker(() => Meteor.user());
  // What the server compares against: an unchanged name is not checked again there, so a
  // name from before today's rule never blocks the rest — and not here either.
  const storedName = user?.profile?.name;
  // The shape the account draws as where players choose: Plow with none, or with one a later
  // release dropped.
  const storedShape = user?.profile?.robotShape;
  const savedShape = isRobotShape(storedShape) ? storedShape : DEFAULT_SHAPE;
  const [username, setUsername] = useState(user ? getUsername(user) : '');
  const [shape, setShape] = useState<RobotShape | ''>(savedShape);
  const shapeLabelId = useId();
  const savedSeconds = chatToastSecondsFor(user?.chatToastSeconds);
  const [seconds, setSeconds] = useState(savedSeconds);
  const secondsLabelId = useId();
  const savedLook = appearanceFor(user?.appearance);
  // The user's own pick alone: the account's can change under the open form, by its feed's first
  // answer or on another device, and a save must not put the old one back.
  const [pick, setPick] = useState<Appearance | null>(null);
  const lookLabelId = useId();
  // The cleanup is what brings the old look back, however the form goes away.
  useEffect(() => {
    previewAppearance(pick);
    return () => previewAppearance(null);
  }, [pick]);
  const nameChanged = username.trim() !== storedName;

  const save = async () => {
    const invalid = nameChanged ? validateUsername(username) : null;
    if (invalid) {
      dispatch({ type: 'error', message: invalid });
      return;
    }
    try {
      // Only for a new name: it is rate limited, as a way to guess a password, and a robot
      // alone must not spend that.
      if (nameChanged) {
        const email = user?.emails?.[0]?.address ?? '';
        await updateProfile({ name: username, email, password: '' });
      }
      if (shape !== savedShape) await setRobotShape({ shape });
      if (seconds !== savedSeconds) await setChatToastSeconds({ seconds });
      if (pick && pick !== savedLook) {
        await setAppearance({ appearance: pick });
        // Before the form closes, or the old look could show until the account's answer is read.
        keepAppearance(pick);
      }
      dispatch({ type: 'close' });
      showToast('Profile saved');
    } catch (error) {
      dispatch({ type: 'error', message: describeError(error).message });
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="mb-3">
        <label className={LABEL} htmlFor="login-profile-username">
          Username
        </label>
        <input
          id="login-profile-username"
          className={INPUT}
          type="text"
          autoComplete="username"
          maxLength={NAME_MAX}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>
      <div className="mb-4" title="For games with Robots set to Player profile.">
        <span id={shapeLabelId} className={LABEL}>
          Your robot
        </span>
        <RobotShapeGroup labelledBy={shapeLabelId} checked={shape} onChoose={setShape} />
      </div>
      <div className="mb-4" title="How long a new message shows in a game.">
        <span id={secondsLabelId} className={LABEL}>
          Chat pop-ups
        </span>
        <RadioGroup
          labelledBy={secondsLabelId}
          className={TOAST_TRACK}
          choices={TOAST_RADIOS}
          checked={CHAT_TOAST_CHOICES.indexOf(seconds)}
          onChoose={(index) => setSeconds(CHAT_TOAST_CHOICES[index])}
        />
      </div>
      {/* mb-1 and the button's mt-3 put Save profile 16px under the group. */}
      <div className="mb-1" title="Auto follows your phone or computer.">
        <span id={lookLabelId} className={LABEL}>
          Appearance
        </span>
        <RadioGroup
          labelledBy={lookLabelId}
          className={LOOK_TRACK}
          choices={LOOK_RADIOS}
          checked={APPEARANCES.indexOf(pick ?? savedLook)}
          onChoose={(index) => setPick(APPEARANCES[index])}
        />
      </div>
      <Messages panel={panel} />
      <button type="submit" className={`${PRIMARY} mt-3`}>
        Save profile
      </button>
      <button
        type="button"
        className={`${GHOST} mt-2`}
        onClick={() => dispatch({ type: 'mode', mode: 'menu' })}
      >
        Cancel
      </button>
    </form>
  );
}

// Account settings: what the user signs in with. Both changes need the current password, so the
// one field serves them. The server checks everything again; this only spares a round trip.
function AccountSettingsForm({ panel, dispatch }: PanelProps) {
  const user = useTracker(() => Meteor.user());
  const storedEmail = user?.emails?.[0]?.address ?? '';
  const [email, setEmail] = useState(storedEmail);
  const [newPassword, setNewPassword] = useState('');
  const [password, setPassword] = useState('');
  const emailChanged = email.trim().toLowerCase() !== storedEmail.toLowerCase();

  const save = async () => {
    const invalid =
      (emailChanged || newPassword ? null : 'Nothing changed.') ??
      (emailChanged ? validateEmail(email) : null) ??
      (newPassword ? validatePassword(newPassword) : null) ??
      (password ? null : NEEDS_PASSWORD);
    if (invalid) {
      dispatch({ type: 'error', message: invalid });
      return;
    }
    // What to say before the reason when only the first of the two calls went through.
    let emailSaved = '';
    try {
      let verify = false;
      // The email first: more can refuse it, and then the password is still the old one too.
      if (emailChanged) {
        const name = user ? getUsername(user) : '';
        verify = (await updateProfile({ name, email, password })).verificationSent;
        emailSaved = `Your new email is saved. ${verify ? `${VERIFY_NEW_EMAIL} ` : ''}Your password did not change: `;
      }
      if (newPassword) await changePassword(password, newPassword);
      if (!verify) {
        dispatch({ type: 'close' });
        showToast('Account saved');
        return;
      }
      // Something to do, so it stays until the user closes it.
      dispatch({ type: 'mode', mode: 'message' });
      dispatch({ type: 'info', message: `Account saved. ${VERIFY_NEW_EMAIL}` });
    } catch (error) {
      dispatch({ type: 'error', message: emailSaved + describeError(error).message });
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="mb-3">
        <label className={LABEL} htmlFor="login-account-email">
          Email
        </label>
        <input
          id="login-account-email"
          className={INPUT}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="mb-3">
        <label className={LABEL} htmlFor="login-new-password">
          New password
        </label>
        <input
          id="login-new-password"
          className={INPUT}
          type="password"
          autoComplete="new-password"
          placeholder="Blank to keep current password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
      </div>
      <div className="mb-3">
        <label className={LABEL} htmlFor="login-old-password">
          Current password
        </label>
        <input
          id="login-old-password"
          className={INPUT}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <Messages panel={panel} />
      <button type="submit" className={`${PRIMARY} mt-3`}>
        Save account
      </button>
      <button
        type="button"
        className={`${GHOST} mt-2`}
        onClick={() => dispatch({ type: 'mode', mode: 'menu' })}
      >
        Cancel
      </button>
    </form>
  );
}

function UserMenu({ panel, dispatch }: PanelProps) {
  // The message-only flow: the panel is down to that one line, and the way out of it is
  // closing the panel.
  if (panel.mode === 'message') return <Messages panel={panel} />;

  if (panel.mode === 'editProfile') return <EditProfileForm panel={panel} dispatch={dispatch} />;

  if (panel.mode === 'accountSettings') {
    return <AccountSettingsForm panel={panel} dispatch={dispatch} />;
  }

  return (
    <>
      <Messages panel={panel} />
      <button
        type="button"
        className={`${GHOST}${panel.error || panel.info ? ' mt-3' : ''}`}
        onClick={() => dispatch({ type: 'mode', mode: 'editProfile' })}
      >
        Edit profile
      </button>
      <button
        type="button"
        className={`${GHOST} mt-2`}
        onClick={() => dispatch({ type: 'mode', mode: 'accountSettings' })}
      >
        Account settings
      </button>
      <button type="button" className={`${PRIMARY} mt-2`} onClick={() => void logout()}>
        Sign out
      </button>
      {/* The same fallback as the landing page's version. */}
      <p className={VERSION}>Version {Meteor.settings.public?.appVersion || 'development'}</p>
    </>
  );
}

// A fixed overlay rather than the layout's <dialog>: these two are raised by an emailed
// link while the page loads, and keep their own state rather than a queued message.
function Dialog({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-start justify-center bg-[rgba(12,20,28,.7)] pt-30"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className={DIALOG}>{children}</div>
    </div>
  );
}

function ResetPasswordDialog({ request }: { request: ResetRequest }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  // `done()` is accounts-base's "the app has finished with this token"; it has to be
  // called on the way out whether or not the password was actually reset.
  const close = () => {
    resetToken.set(null);
    request.done();
  };

  const set = async () => {
    const invalid = validatePassword(password);
    if (invalid) {
      setError(invalid);
      return;
    }
    try {
      await resetPassword(request.token, password);
      close();
      notice.set({ kind: 'reset' });
    } catch (failure) {
      setError(describeError(failure).message);
    }
  };

  return (
    <Dialog label="Reset password">
      <button
        type="button"
        className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-xl leading-none text-white/60 hover:bg-raised hover:text-white"
        aria-label="Close"
        onClick={close}
      >
        ×
      </button>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void set();
        }}
      >
        <label className={LABEL} htmlFor="reset-password-new-password">
          New password
        </label>
        <input
          id="reset-password-new-password"
          className={INPUT}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && (
          <div role="alert" className="mt-3 text-sm text-balance text-error">
            {error}
          </div>
        )}
        <button type="submit" className={`${PRIMARY} mt-3`}>
          Set password
        </button>
      </form>
    </Dialog>
  );
}

function NoticeDialog({ state, user }: { state: Notice; user: Meteor.User | null }) {
  const heading =
    state.kind === 'verified' ? 'Email verified' : state.kind === 'reset' ? 'Password reset' : null;

  return (
    <Dialog label={heading ?? 'Error'}>
      {heading ? (
        <>
          <p className="mb-2 font-semibold">{heading}</p>
          <p className="mb-5">You are now logged in as: {user ? getUsername(user) : ''}</p>
        </>
      ) : (
        <p role="alert" className="mb-5 text-balance text-error">
          {state.kind === 'error' && state.message}
        </p>
      )}
      <button type="button" className={PRIMARY} onClick={() => notice.set(null)}>
        Dismiss
      </button>
    </Dialog>
  );
}

export function AccountsMenu() {
  const user = useTracker(() => Meteor.user());
  const userId = useTracker(() => Meteor.userId());
  const loggingIn = useTracker(() => Meteor.loggingIn());
  const request = useTracker(() => resetToken.get());
  const pending = useTracker(() => notice.get());
  const [panel, dispatch] = useReducer(panelReducer, initialPanel);
  const toggleRef = useRef<HTMLAnchorElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // A login — or a session restored on load — is the answer to whatever the panel was
  // asking, and a sign-out leaves nothing on screen worth keeping either.
  useEffect(() => {
    dispatch({ type: 'close' });
  }, [userId]);

  useEffect(() => {
    if (!panel.open) return;
    const onClick = (event: MouseEvent) => {
      // A document-level click always has an element target; `EventTarget` is the wider
      // type the DOM lib gives it for the cases (window, XHR) this listener never sees.
      const target = event.target as Node;
      // The toggle has its own handler; without this exemption the two would cancel out.
      if (toggleRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      dispatch({ type: 'close' });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch({ type: 'close' });
    };
    // Capture, not bubble. React runs an onClick handler at its own root and flushes the
    // re-render before the event reaches document, so a link that switches the panel's mode
    // is already off the DOM by then and `panelRef.contains` reads it as an outside click.
    // The capture phase runs before all of that, while the target is still in the panel.
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panel.open]);

  // The robot the account draws as where players choose, as Edit profile shows it checked.
  const storedShape = user?.profile?.robotShape;
  const menuShape = isRobotShape(storedShape) ? storedShape : DEFAULT_SHAPE;

  // The spinner replaces the link, but never the panel: a round trip to the server flips
  // `Meteor.loggingIn()` on and off, and unmounting the form over it would drop the address
  // the user typed — leaving them to retype it after every refused password.
  const widget = (
    <>
      {loggingIn ? (
        <span className={`${TOGGLE} text-white/55`} role="status">
          <span
            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
            aria-hidden="true"
          />
          <span className="sr-only">Signing in</span>
        </span>
      ) : (
        <a
          id={user ? 'login-name-link' : 'login-sign-in-link'}
          ref={toggleRef}
          className={`${TOGGLE} gap-2 text-white/55 hover:text-white`}
          href="#"
          onClick={(event) => {
            event.preventDefault();
            dispatch({ type: 'toggle', home: user ? 'menu' : 'signIn' });
          }}
        >
          {/* Inside the link, so a click on the robot opens the menu as the name does. */}
          {user && <ShapePicture shape={menuShape} className="size-6 flex-none" />}
          <span className="truncate">{user ? getUsername(user) : 'Sign in'}</span>
        </a>
      )}
      {panel.open && (
        <div className={PANEL} ref={panelRef}>
          {user ? (
            <UserMenu panel={panel} dispatch={dispatch} />
          ) : (
            <SignInPanel panel={panel} dispatch={dispatch} />
          )}
        </div>
      )}
    </>
  );

  // The dialogs sit outside the widget: an emailed link is followed with the panel shut,
  // and while a login is still in flight.
  return (
    <>
      {widget}
      {request && <ResetPasswordDialog request={request} />}
      {pending && <NoticeDialog state={pending} user={user} />}
    </>
  );
}
