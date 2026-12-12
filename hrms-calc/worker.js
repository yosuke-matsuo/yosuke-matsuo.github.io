import {search} from './core.js?v=20261212-5';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
