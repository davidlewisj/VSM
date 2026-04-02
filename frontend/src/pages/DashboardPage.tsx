import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { valueStreamService } from '../services/api';
import type { ValueStream } from '../types/index';
import '../styles/dashboard.css';

export const DashboardPage = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [streams, setStreams] = useState<ValueStream[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [streamToDelete, setStreamToDelete] = useState<ValueStream | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    department: '',
  });

  useEffect(() => {
    loadStreams();
  }, []);

  const loadStreams = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await valueStreamService.getAll();
      setStreams(data);
    } catch (err) {
      console.error('Failed to load streams:', err);
      setError('Could not load your streams. Refresh and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateStream = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsCreating(true);
      setError('');
      const newStream = await valueStreamService.create(
        formData.name,
        formData.description,
        formData.department
      );
      setStreams([newStream, ...streams]);
      setFormData({ name: '', description: '', department: '' });
      setShowNewForm(false);
      setNotice('New stream created.');
    } catch (err) {
      console.error('Failed to create stream:', err);
      setError('Could not create stream. Check your input and try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteStream = async () => {
    if (!streamToDelete) return;
    try {
      setDeletingId(streamToDelete.id);
      setError('');
      await valueStreamService.delete(streamToDelete.id);
      setStreams(streams.filter((s) => s.id !== streamToDelete.id));
      setStreamToDelete(null);
      setNotice('Stream deleted.');
    } catch (err) {
      console.error('Failed to delete stream:', err);
      setError('Could not delete stream right now.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenStream = (id: number) => {
    navigate(`/canvas/${id}`);
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <h1>Value Stream Mapping</h1>
        <div className="header-actions">
          <span className="user-info">Welcome, {user?.name}</span>
          <button onClick={handleLogout} className="btn-secondary">
            Logout
          </button>
        </div>
      </header>

      <div className="dashboard-content">
        <div className="content-header">
          <h2>Your Value Streams</h2>
          <button
            onClick={() => setShowNewForm(!showNewForm)}
            className="btn-primary"
          >
            {showNewForm ? 'Cancel' : 'New Stream'}
          </button>
        </div>

        {error && <div className="error-message">{error}</div>}
        {notice && <div className="notice-message">{notice}</div>}

        {showNewForm && (
          <form onSubmit={handleCreateStream} className="new-stream-form">
            <div className="form-group">
              <label htmlFor="name">Stream Name *</label>
              <input
                id="name"
                type="text"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                required
                placeholder="e.g., New patient intake"
              />
            </div>

            <div className="form-group">
              <label htmlFor="description">Description</label>
              <textarea
                id="description"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                placeholder="Describe this process..."
                rows={3}
              />
            </div>

            <div className="form-group">
              <label htmlFor="department">Department</label>
              <input
                id="department"
                type="text"
                value={formData.department}
                onChange={(e) =>
                  setFormData({ ...formData, department: e.target.value })
                }
                placeholder="e.g., Operations"
              />
            </div>

            <button type="submit" className="btn-primary" disabled={isCreating}>
              {isCreating ? 'Creating...' : 'Create Stream'}
            </button>
          </form>
        )}

        {loading ? (
          <p>Loading...</p>
        ) : streams.length === 0 ? (
          <p className="empty-state">
            No value streams yet. Create one to get started!
          </p>
        ) : (
          <div className="streams-grid">
            {streams.map((stream) => (
              <div key={stream.id} className="stream-card">
                <h3>{stream.name}</h3>
                {stream.description && <p>{stream.description}</p>}
                {stream.department && <span className="badge">{stream.department}</span>}
                <div className="stream-actions">
                  <button
                    onClick={() => handleOpenStream(stream.id)}
                    className="btn-primary"
                    disabled={deletingId === stream.id}
                  >
                    Open
                  </button>
                  <button
                    onClick={() => setStreamToDelete(stream)}
                    className="btn-danger"
                    disabled={deletingId === stream.id}
                  >
                    {deletingId === stream.id ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {streamToDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3>Delete stream?</h3>
            <p>
              This will permanently delete <strong>{streamToDelete.name}</strong>.
            </p>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setStreamToDelete(null)}>
                Cancel
              </button>
              <button className="btn-danger" onClick={handleDeleteStream} disabled={deletingId !== null}>
                Confirm delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
