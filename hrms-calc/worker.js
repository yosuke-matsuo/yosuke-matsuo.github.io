import {search} from './core.js?v=20261213-4';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
