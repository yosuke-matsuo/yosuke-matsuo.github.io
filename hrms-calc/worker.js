import {search} from './core.js?v=20261212-9';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
