import { useState } from 'react'
import { EyeOff, Trash2 } from 'lucide-react'
import type { Track } from '../types'
import { ConfirmModal } from './ConfirmModal'

export type RemovalKind = 'hide' | 'delete'
type DeleteSongsModalProps = {
  tracks: Track[]
  /** What this person may do. The first choice is selected to begin with. */
  choices: RemovalKind[]
  /** With a Musync server, deleting erases the music file itself. */
  deletesFiles: boolean
  note?: string
  onClose: () => void
  onConfirm: (kind: RemovalKind) => void
}

export function DeleteSongsModal({ tracks, choices, deletesFiles, note, onClose, onConfirm }: DeleteSongsModalProps) {
  const [kind, setKind] = useState(choices[0])
  const one = tracks.length === 1
  const songs = one ? 'this song' : `${tracks.length} songs`
  const files = one ? 'the file' : `${tracks.length} files`
  const explanation = {
    hide: `${one ? 'It' : 'They'} will no longer appear in your library. ${one ? 'The music file stays' : 'The music files stay'} on the NAS, and you can bring hidden songs back in Settings.`,
    delete: deletesFiles ? `This permanently erases ${files} from your NAS, for everyone who uses Musync. It skips the recycle bin and cannot be undone.` : `${one ? 'This song' : `These ${tracks.length} songs`} will be removed from your library and playlists right away. This cannot be undone.`,
  }
  return <ConfirmModal title={choices.length > 1 ? `Hide or delete ${songs}?` : `${kind === 'hide' ? 'Hide' : 'Delete'} ${songs}?`} onClose={onClose} onConfirm={() => onConfirm(kind)}
    action={kind === 'hide' ? <><EyeOff size={15}/>Hide {one ? 'song' : 'songs'}</> : <><Trash2 size={15}/>{deletesFiles ? `Delete ${files}` : `Delete ${one ? 'song' : 'songs'}`}</>}>
    {choices.length > 1 ? <fieldset className="removal-choices"><legend className="sr-only">What to do</legend>{choices.map(choice => <label key={choice} className={kind === choice ? 'selected' : ''}><input type="radio" name="removal" checked={kind === choice} onChange={() => setKind(choice)}/><span><strong>{choice === 'hide' ? 'Hide from my library' : 'Delete from the NAS'}</strong><small>{explanation[choice]}</small></span></label>)}</fieldset>
    : <p className="delete-confirm-copy">{explanation[kind]}{note && ` ${note}`}</p>}
    {one && <div className="delete-confirm-track"><img src={tracks[0].cover} alt=""/><span><strong>{tracks[0].title}</strong><small>{tracks[0].artist}</small></span></div>}
  </ConfirmModal>
}
