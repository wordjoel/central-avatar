import { useMemo, useState } from 'react';
import { useApp } from './state/AppState';
import { NavContext, SECTIONS, type SectionId } from './state/NavContext';
import { Admin } from './screens/Admin';
import { AvatarStudio } from './screens/AvatarStudio';
import { Dashboard } from './screens/Dashboard';
import { History } from './screens/History';
import { Integrations } from './screens/Integrations';
import { Languages } from './screens/Languages';
import { Library } from './screens/Library';
import { Personality } from './screens/Personality';
import { Room } from './screens/Room';
import { VoiceSettings } from './screens/VoiceSettings';

const SCREENS: Record<SectionId, () => JSX.Element> = {
  dashboard: Dashboard,
  studio: AvatarStudio,
  library: Library,
  room: Room,
  voice: VoiceSettings,
  personality: Personality,
  languages: Languages,
  integrations: Integrations,
  history: History,
  admin: Admin,
};

export function App(): JSX.Element {
  const [section, setSection] = useState<SectionId>('dashboard');
  const { avatars, selected, selectedId, selectAvatar, provider, loading, error } = useApp();
  const nav = useMemo(() => ({ section, go: setSection }), [section]);
  const current = SECTIONS.find((item) => item.id === section) ?? SECTIONS[0];
  const Screen = SCREENS[section];

  return (
    <NavContext.Provider value={nav}>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">ON</div>
            <div className="brand-text">
              <strong>Central ON</strong>
              <span>Avatar</span>
            </div>
          </div>

          <nav className="nav" aria-label="Navegação principal">
            <span className="nav-label">Plataforma</span>
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item${item.id === section ? ' is-active' : ''}`}
                onClick={() => setSection(item.id)}
                title={item.description}
              >
                <span className="nav-icon" aria-hidden="true">
                  {item.icon}
                </span>
                {item.label}
              </button>
            ))}
          </nav>

          <div className="sidebar-footer">
            <span className="small muted">Orquestrador</span>
            <strong className="small">{provider?.mode === 'hermes' ? 'Hermes conectado' : 'Local (contingência)'}</strong>
            <span className="small muted">
              {provider?.mode === 'hermes' ? provider.hermesHost : 'Hermes não configurado'}
            </span>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar-title">
              <span>{current.description}</span>
              <strong>{current.label}</strong>
            </div>

            <div className="topbar-right">
              <span className={`badge ${provider?.mode === 'hermes' ? 'badge-ok' : 'badge-warn'}`}>
                {provider?.mode === 'hermes' ? 'Hermes' : 'Modo local'}
              </span>
              <div className="avatar-picker">
                <select
                  value={selectedId ?? ''}
                  onChange={(event) => selectAvatar(event.target.value)}
                  aria-label="Avatar selecionado"
                >
                  {avatars.length === 0 && <option value="">Sem avatares</option>}
                  {avatars.map((avatar) => (
                    <option key={avatar.id} value={avatar.id}>
                      {avatar.name}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setSection('room')}>
                Abrir sala
              </button>
            </div>
          </header>

          <main className="page">
            {error && (
              <div className="notice notice-danger">
                <strong>Falha de comunicação</strong>
                <div className="small">{error}</div>
              </div>
            )}
            {loading ? (
              <div className="empty-state">
                <strong>Carregando plataforma…</strong>
                <p className="muted small">Conectando à API local.</p>
              </div>
            ) : (
              <Screen />
            )}
            {!loading && selected && (
              <p className="small muted">
                Avatar ativo: <strong>{selected.name}</strong> · {selected.personality.role} · idioma{' '}
                {selected.voice.language}
              </p>
            )}
          </main>
        </div>
      </div>
    </NavContext.Provider>
  );
}
