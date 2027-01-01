import { startSignIn } from '../data/api.ts';

export function SignIn({ error }: { error: string | null }) {
  return (
    <main className="sign-in">
      <h1>Where is it</h1>
      <p>Find anything in the house.</p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <button className="primary" onClick={() => void startSignIn()}>
        Sign in with Google
      </button>
    </main>
  );
}
