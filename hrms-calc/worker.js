import {search} from './core.js?v=20261212-8';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
