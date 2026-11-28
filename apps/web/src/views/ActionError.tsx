// Why an action failed: one sentence, plus the reasons when the server named them
// (the publish gate does).
export type ActionFailure = { message: string; reasons?: readonly string[] };

export function ActionError({ failure }: { failure: ActionFailure }) {
  return (
    <div className="error" role="alert">
      <p>{failure.message}</p>
      {failure.reasons?.length ? (
        <ul>
          {failure.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
