import {useState} from 'react';
import { Heart } from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import {useSaved} from '../context/SavedContext';
import './SaveButton.css';
export default function SaveButton({productId,title,detail=false}) {
 const {userId,ids,loading,error,toggle,refresh}=useSaved();const [feedback,setFeedback]=useState('');const navigate=useNavigate();const saved=ids.has(productId);
 async function click(event){
  event.preventDefault();event.stopPropagation();setFeedback('');
  if(!userId){navigate(`/login?redirect=${encodeURIComponent(`/products/${productId}?save=1`)}`);return;}
  if(error)return;
  try{await toggle(productId);}catch(e){setFeedback(e.message);}
 }
 // unslop-anything-ignore clickable-div -- the wrapper only stops card-link propagation; the control is the <button> inside.
 return <div className={detail?'save-control save-detail':'save-control save-overlay'} onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
  <button type="button" className="save-heart" aria-label={`${saved?'Remove saved item':'Save item'}: ${title}`} aria-pressed={saved} disabled={loading||!!error} onClick={click}>
   <Heart size={23} strokeWidth={2} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />{detail&&<span>{saved?'Saved':'Save'}</span>}
  </button>{(feedback||error)&&<div className="save-error"><p role="alert">{feedback||error}</p>{error&&<button type="button" disabled={loading} onClick={async e=>{e.preventDefault();e.stopPropagation();setFeedback('');await refresh();}}>Retry saved items</button>}</div>}
 </div>;
}
