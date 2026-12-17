import { useEffect, useState, type FormEvent } from 'react'
import { Check, FolderOpen, FolderPlus, KeyRound, Trash2, UserRound, X } from 'lucide-react'
import { api, errorMessage } from '../lib/server'
import type { PeopleFolders, ServerUser } from '../types'
import { CopyLine } from './CopyLine'

function ResetCodeModal({ person, onClose }: { person: ServerUser; onClose: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const create = () => { setError(''); api.createResetCode(person.id).then(result => setCode(result.code), reason => setError(errorMessage(reason))) }
  return <div className="modal-backdrop" onClick={onClose}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="reset-code-title" onClick={event => event.stopPropagation()}>
    <div className="modal-heading"><h3 id="reset-code-title">Reset {person.username}’s password</h3><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    {code ? <>
      <p className="modal-description">Give this code to {person.username} privately. On the sign-in page they choose <b>Forgot your password?</b> and enter it with a new password.</p>
      <CopyLine text={code} label="Copy code"/>
      <p className="modal-description">It works once, for 24 hours. A new code replaces it.</p>
    </> : <p className="modal-description">You’ll get a code to pass on. {person.username} uses it to choose a new password, so you never see it. Their current password works until then.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions">{code ? <button className="primary-button compact" onClick={onClose}>Done</button> : <><button className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button compact" onClick={create}>Create code</button></>}</div>
  </div></div>
}

/** The owner matches a person with their NAS profile. The person then picks the music folder in it themselves. */
function ProfileModal({ person, people, onClose, onSaved }: { person: ServerUser; people: ServerUser[]; onClose: () => void; onSaved: (person: ServerUser) => void }) {
  const [place, setPlace] = useState<PeopleFolders | null>(null)
  const [own, setOwn] = useState(person.profile !== null)
  const [profile, setProfile] = useState(person.profile)
  const [shared, setShared] = useState(person.sharedLibrary)
  const [newProfile, setNewProfile] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const taken = new Map(people.filter(other => other.id !== person.id && other.profile !== null).map(other => [other.profile!, other.username]))

  useEffect(() => {
    api.nasProfiles().then(found => {
      setPlace(found)
      // Suggest the profile with the same name; the owner still has to confirm it.
      setProfile(current => current ?? found.folders.find(name => name.toLocaleLowerCase() === person.username.toLocaleLowerCase()) ?? null)
    }, reason => setError(errorMessage(reason)))
  }, [person.username])
  const save = async (chosen: string | null, create = false) => {
    if (person.folder !== null && chosen !== person.profile && !window.confirm(`${person.username} will stop seeing the songs in ${person.folder}. The files stay on the NAS. Continue?`)) return
    setWorking(true); setError('')
    try { onSaved(await api.setProfile(person.id, { profile: chosen, shared: chosen === null || shared, create })) } catch (reason) { setError(errorMessage(reason)); setWorking(false) }
  }

  return <div className="modal-backdrop" onClick={onClose}><div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="person-profile-title" onClick={event => event.stopPropagation()}>
    <div className="modal-heading"><h3 id="person-profile-title">{person.username}’s music</h3><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    <fieldset className="removal-choices"><legend className="sr-only">Which music {person.username} uses</legend>
      <label className={own ? '' : 'selected'}><input type="radio" name="person-music" checked={!own} onChange={() => setOwn(false)}/><span><strong>Your shared library only</strong><small>They can play, rate and hide your songs, and make playlists. They cannot change anything for others.</small></span></label>
      <label className={own ? 'selected' : ''}><input type="radio" name="person-music" checked={own} onChange={() => setOwn(true)}/><span><strong>Music from their own NAS profile</strong><small>They pick the folder themselves after signing in. They can import, edit and delete songs there, and nobody else sees them in Musync.</small></span></label>
    </fieldset>
    {own && place && !place.available && <section><h4>Connect the NAS profiles first</h4>
      <p>On a Synology NAS, everyone’s profile is in the <b>homes</b> folder. Add this line to compose.yaml, below the music line. If homes is on another volume, change the part before the colon.</p>
      <CopyLine text="- /volume1/homes:/people" label="Copy line"/>
      <p>In Container Manager, open <b>Project → musync</b>, stop it, then choose <b>Action → Build</b>. You only do this once.</p>
      <p>Then open this window again to choose {person.username}’s profile. Until then, {person.username} uses your shared library.</p>
    </section>}
    {own && place?.available && <section><h4>Which profile is {person.username}’s?</h4>
      <p>Choose carefully: {person.username} can open the folders in it.</p>
      <ul className="folder-list" aria-label="NAS profiles">{place.folders.map(name => <li key={name}><button type="button" aria-pressed={profile === name} disabled={taken.has(name)} onClick={() => setProfile(name)}><UserRound size={15}/> <span>{name}</span>{taken.has(name) ? <small>{taken.get(name)}</small> : profile === name && <Check size={15}/>}</button></li>)}</ul>
      <form className="import-folder" onSubmit={event => { event.preventDefault(); void save(newProfile.trim(), true) }}><input className="modal-input" name="new-profile" aria-label="New folder name" placeholder="No NAS profile? Name a new folder" required maxLength={100} value={newProfile} onChange={event => setNewProfile(event.target.value)}/><button className="secondary-button" disabled={working || !newProfile.trim()}><FolderPlus size={15}/> Create and use</button></form>
      <label className="settings-toggle person-shared"><input type="checkbox" checked={shared} onChange={event => setShared(event.target.checked)}/><span><strong>Also show them my shared library</strong><small>They can play your songs but not change them.</small></span></label>
    </section>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancel</button>{own
      ? place?.available && <button className="primary-button compact" disabled={working || !profile} onClick={() => void save(profile)}>{profile ? `Use “${profile}”` : 'Choose a profile'}</button>
      : <button className="primary-button compact" disabled={working} onClick={() => void save(null)}>Save</button>}</div>
  </div></div>
}

const summary = (person: ServerUser) => person.isAdmin ? 'Owner · looks after the shared library' : person.profile === null ? 'Listens to your shared library'
  : `${person.folder === null ? `NAS profile: ${person.profile}, no folder chosen yet` : `Own music: ${person.folder}`}${person.sharedLibrary ? ' · also sees your shared library' : ''}`

/** Settings, for the owner: who can sign in, and which music they use. */
export function PeopleSettings({ onMessage }: { onMessage: (message: string) => void }) {
  const [people, setPeople] = useState<ServerUser[]>([])
  const [newPerson, setNewPerson] = useState({ username: '', password: '' })
  const [matching, setMatching] = useState<ServerUser | null>(null)
  const [resetting, setResetting] = useState<ServerUser | null>(null)

  useEffect(() => { api.users().then(setPeople).catch(error => onMessage(errorMessage(error))) }, [onMessage])

  const addPerson = async (event: FormEvent) => {
    event.preventDefault()
    const username = newPerson.username.trim()
    try {
      const added = await api.addUser(username, newPerson.password)
      setPeople(current => [...current, added])
      setNewPerson({ username: '', password: '' })
      setMatching(added)
    } catch (error) { onMessage(errorMessage(error)) }
  }
  const removePerson = (person: ServerUser) => {
    if (!window.confirm(`Remove ${person.username}? Their playlists, favorites and listening history will be deleted. This cannot be undone.${person.folder === null ? '' : ' Their music files stay on the NAS.'}`)) return
    api.removeUser(person.id).then(() => { setPeople(current => current.filter(item => item.id !== person.id)); onMessage(`${person.username} was removed.`) }).catch(error => onMessage(errorMessage(error)))
  }

  return <section><h2>People</h2>
    {people.map(person => <div className="settings-person" key={person.id}><span><strong>{person.username}</strong><small>{summary(person)}</small></span>{!person.isAdmin && <div>
      <button className="icon-button" onClick={() => { onMessage(''); setMatching(person) }} aria-label={`Choose ${person.username}’s music`} title="Choose their music"><FolderOpen size={16}/></button>
      <button className="icon-button" onClick={() => { onMessage(''); setResetting(person) }} aria-label={`Reset ${person.username}’s password`} title="Reset password"><KeyRound size={16}/></button>
      <button className="icon-button" onClick={() => removePerson(person)} aria-label={`Remove ${person.username}`} title="Remove person"><Trash2 size={16}/></button>
    </div>}</div>)}
    <form className="settings-form" onSubmit={event => void addPerson(event)}>
      <input className="modal-input" name="new-person" aria-label="New person’s name" placeholder="Name" autoComplete="off" required maxLength={40} value={newPerson.username} onChange={event => setNewPerson(current => ({ ...current, username: event.target.value }))}/>
      <input className="modal-input" name="new-person-password" aria-label="New person’s password" placeholder="Password (8 or more)" type="password" autoComplete="new-password" required minLength={8} value={newPerson.password} onChange={event => setNewPerson(current => ({ ...current, password: event.target.value }))}/>
      <button className="secondary-button">Add person</button>
    </form>
    {matching && <ProfileModal person={matching} people={people} onClose={() => { setMatching(null); onMessage('') }} onSaved={saved => { setPeople(current => current.map(person => person.id === saved.id ? saved : person)); setMatching(null); onMessage(saved.profile === null ? `${saved.username} can sign in and uses your shared library.` : saved.folder === null ? `${saved.username} can now sign in and choose their music folder.` : `${saved.username} was updated.`) }}/>}
    {resetting && <ResetCodeModal person={resetting} onClose={() => setResetting(null)}/>}
  </section>
}
