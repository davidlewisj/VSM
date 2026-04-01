import { useParams, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Stage, Layer, Rect, Text } from 'react-konva';
import { useAuth } from '../hooks/useAuth';
import { valueStreamService } from '../services/api';
import type { ValueStream } from '../types/index';
import '../styles/canvas.css';

export const CanvasPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [stream, setStream] = useState<ValueStream | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (id) {
      loadStream();
    }
  }, [id]);

  const loadStream = async () => {
    try {
      setLoading(true);
      const data = await valueStreamService.getById(parseInt(id!));
      setStream(data);
    } catch (err) {
      console.error('Failed to load stream:', err);
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!stream) return;

    try {
      setSaving(true);
      await valueStreamService.update(stream.id, {
        map_json: stream.map_json,
      });
      alert('Stream saved successfully!');
    } catch (err) {
      console.error('Failed to save stream:', err);
      alert('Failed to save stream');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="canvas-container"><p>Loading...</p></div>;
  }

  if (!stream) {
    return <div className="canvas-container"><p>Stream not found</p></div>;
  }

  return (
    <div className="canvas-page">
      <div className="canvas-header">
        <div className="header-left">
          <button onClick={() => navigate('/dashboard')} className="btn-secondary">
            ← Back
          </button>
          <h2>{stream.name}</h2>
        </div>
        <div className="header-right">
          <button onClick={handleSave} className="btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      <div className="canvas-content">
        <aside className="canvas-sidebar">
          <h3>Tools</h3>
          <div className="tool-group">
            <h4>Step Types</h4>
            <button className="tool-button">Process</button>
            <button className="tool-button">Delay</button>
            <button className="tool-button">Information</button>
            <button className="tool-button">Decision</button>
            <button className="tool-button">External</button>
          </div>
        </aside>

        <main className="canvas-main">
          <Stage width={1200} height={600} className="konva-stage">
            <Layer>
              {/* Sample step boxes */}
              {stream.map_json.steps.map((step) => (
                <Rect
                  key={step.id}
                  x={step.x}
                  y={step.y}
                  width={120}
                  height={80}
                  fill="#2563eb"
                  stroke="#1e40af"
                  strokeWidth={2}
                  cornerRadius={4}
                />
              ))}
              {stream.map_json.steps.map((step) => (
                <Text
                  key={`text-${step.id}`}
                  x={step.x}
                  y={step.y + 30}
                  width={120}
                  text={step.name}
                  fontSize={12}
                  fill="white"
                  align="center"
                  verticalAlign="middle"
                />
              ))}
            </Layer>
          </Stage>
        </main>

        <aside className="canvas-panel">
          <h3>Properties</h3>
          <p className="text-sm">Select a step to edit its properties</p>
        </aside>
      </div>
    </div>
  );
};
