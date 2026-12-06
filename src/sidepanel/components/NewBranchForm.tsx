import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../../services/branches';

interface Props {
  parentName?: string;
  initialContext?: string;
  /** Number of surrounding chat messages captured with the selection. */
  capturedCount?: number;
  onCreate: (name: string, context: string) => void;
  onCancel: () => void;
}

export function NewBranchForm({ parentName, initialContext = '', capturedCount = 0, onCreate, onCancel }: Props) {
  const [name, setName] = useState('');
  const [context, setContext] = useState(initialContext);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onCreate(name, context);
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2>{parentName ? `Branch from “${parentName}”` : 'New branch'}</h2>
      <label>
        Name
        <input autoFocus value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pricing alternatives" />
      </label>
      <label>
        Starting context <small>(optional)</small>
        <textarea rows={4} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Text to explore in this branch" />
      </label>
      {capturedCount > 0 && (
        <p className="note">Captured with {capturedCount} surrounding chat message{capturedCount > 1 ? 's' : ''} for reference.</p>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={!name.trim()}>Create branch</button>
      </div>
    </form>
  );
}
