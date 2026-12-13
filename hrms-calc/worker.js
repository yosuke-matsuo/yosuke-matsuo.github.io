import {search} from './core.js?v=20261213-6';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
