import {search} from './core.js?v=20261213-5';
onmessage=({data})=>{try{postMessage(search(data));}catch(e){postMessage({error:e.message});}};
