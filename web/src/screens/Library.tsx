import { AvatarPortrait } from '../avatar/AvatarPortrait';
import { useApp } from '../state/AppState';
import { useNav } from '../state/NavContext';
import { Badge, Button, Card, EmptyState } from '../ui/controls';

export function Library(): JSX.Element {
  const { avatars, selectedId, selectAvatar, createAvatar, removeAvatar, setError } = useApp();
  const nav = useNav();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Biblioteca de avatares</h1>
          <p className="page-sub">
            Cada personagem tem identidade visual, voz e personalidade próprias, persistidas no servidor.
          </p>
        </div>
        <div className="section-actions">
          <Button
            variant="primary"
            onClick={() => {
              void createAvatar()
                .then(() => nav.go('studio'))
                .catch((error: unknown) =>
                  setError(error instanceof Error ? error.message : 'Falha ao criar avatar.'),
                );
            }}
          >
            Criar novo avatar
          </Button>
        </div>
      </div>

      {avatars.length === 0 ? (
        <Card>
          <EmptyState title="Nenhum avatar na biblioteca">
            Crie um avatar para configurar aparência, voz e personalidade.
          </EmptyState>
        </Card>
      ) : (
        <div className="avatar-grid">
          {avatars.map((avatar) => (
            <div
              key={avatar.id}
              className={`avatar-card${avatar.id === selectedId ? ' is-selected' : ''}`}
            >
              <div className="avatar-card-top">
                <AvatarPortrait avatar={avatar} size={78} />
                <div className="avatar-card-meta">
                  <strong>{avatar.name}</strong>
                  <span>{avatar.personality.role}</span>
                  <span className="small">
                    {avatar.appearance.presentation === 'feminine'
                      ? 'feminino'
                      : avatar.appearance.presentation === 'masculine'
                        ? 'masculino'
                        : 'neutro'}{' '}
                    · {avatar.appearance.age} anos
                  </span>
                </div>
              </div>

              <div className="chip-row">
                <Badge tone="accent">{avatar.voice.language}</Badge>
                <Badge tone="accent">{avatar.appearance.portrait ? 'fotorrealista' : 'rig 3D'}</Badge>
                <Badge>{avatar.personality.tone}</Badge>
                <Badge>{avatar.appearance.hair.style}</Badge>
              </div>

              <div className="avatar-card-actions">
                <Button
                  onClick={() => {
                    selectAvatar(avatar.id);
                    nav.go('room');
                  }}
                  variant="primary"
                >
                  Conversar
                </Button>
                <Button
                  onClick={() => {
                    selectAvatar(avatar.id);
                    nav.go('studio');
                  }}
                >
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (!window.confirm(`Excluir "${avatar.name}"?`)) return;
                    void removeAvatar(avatar.id).catch((error: unknown) =>
                      setError(error instanceof Error ? error.message : 'Falha ao excluir avatar.'),
                    );
                  }}
                >
                  Excluir
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
