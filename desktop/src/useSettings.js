import { useState, useEffect, useRef } from 'react';
import { api } from './api';

export function useSettings(setNotice, engineToTool, editing) {
  const [leadModelsList, setLeadModelsList] = useState([]);
  const [modelsLoading,setModelsLoading]=useState(false);
  const [modelsError,setModelsError]=useState('');
  const [coderModelsList, setCoderModelsList] = useState([]);
  const [leadCli, setLeadCli] = useState('');
  const [leadModel, setLeadModel] = useState('');
  const [coderCli, setCoderCli] = useState('');
  const [coderModel, setCoderModel] = useState('');
  const [leadAccount,setLeadAccount]=useState(null),[coderAccount,setCoderAccount]=useState(null);
  const [leadReasoning,setLeadReasoning]=useState('default'),[coderReasoning,setCoderReasoning]=useState('default');
  const [savingConfig, setSavingConfig] = useState(false);
  const [budget, setBudget] = useState('0.1');
  const [usageLoading, setUsageLoading] = useState(false);
  const [showUsageEmail, setShowUsageEmail] = useState(false);
  const [usageData, setUsageData] = useState({});
  const [usageError,setUsageError]=useState('');
  const [ensembleMode, setEnsembleMode] = useState('parallel');
  const [poolState, setPoolState] = useState({count:3, adding:false, newTitle:'', newCli:'Antigravity', newPrompt:''});
  const [rolesConfig, setRolesConfig] = useState([]);
  const [savedRoles, setSavedRoles] = useState(null);

  function restoreSettings(data = savedRoles) {
    if (!data) return;
    const {roles, ensemble} = data;
    const lead = roles.find(r => r.name === 'lead');
    const coder = roles.find(r => r.name === 'coder');
    if (lead) { setLeadCli(lead.cli); setLeadModel(lead.model);setLeadReasoning(lead.reasoningEffort||"default"); }
    if (coder) { setCoderCli(coder.cli); setCoderModel(coder.model);setCoderReasoning(coder.reasoningEffort||"default"); }
    const ordered = ensemble.members.map(m => roles.find(r => r.id === m.id) ?? {
      ...m, name:m.id, title:m.role, cli:m.cli, custom:true,
    });
    for (const role of roles) if (!ordered.some(r => r.id === role.id)) ordered.push(role);
    setRolesConfig(ordered.map(r => ({ ...r, isCustom:r.custom })));
    setEnsembleMode(ensemble.mode);
    setBudget(String(ensemble.budget.maxUsd));
    setPoolState(prev => ({ ...prev, count:ensemble.members.length, adding:false, openMenu:null }));
  }

  const latest = useRef({editing,savingConfig,savedRoles});
  latest.current={editing,savingConfig,savedRoles};
  useEffect(() => {
    let cancelled=false,timer;
    async function poll() {
      try {
        if (!latest.current.editing && !latest.current.savingConfig) {
          const data=await api('roles?cached=1');
          if(!cancelled && !latest.current.editing && !latest.current.savingConfig && data.revision!==latest.current.savedRoles?.revision) {
            setSavedRoles(data);restoreSettings(data);
          }
        }
      } catch(error) {if(!cancelled && !latest.current.savedRoles) setNotice(error.message);}
      finally {if(!cancelled) timer=setTimeout(poll,1500);}
    }
    poll();
    return ()=>{cancelled=true;clearTimeout(timer);};
  }, []);
  async function refreshSettings(snapshot=null) {
    const data=snapshot?.roles?snapshot:await api('roles?cached=1');
    setSavedRoles(data);restoreSettings(data);return data;
  }

  async function fetchUsage() {
    setUsageLoading(true);
    setUsageError('');
    setShowUsageEmail(false);
    try { setUsageData(await api('usage?refresh=1')); }
    catch (error) { setUsageError(error.message); setNotice(error.message); }
    finally { setUsageLoading(false); }
  }

  async function fetchModels() {
    setModelsLoading(true);setModelsError('');
    try {
      const data = await api('models');
      setLeadModelsList(data.leadModels);setLeadAccount(data.leadAccount||null);setCoderAccount(data.coderAccount||null);
      setCoderModelsList(data.coderModels);
    } catch (error) { setModelsError(error.message);setNotice(error.message); }
    finally {setModelsLoading(false);}
  }

  async function handleSaveConfig(section) {
    if (savingConfig) return false;
    setSavingConfig(true);
    try {
      let payload;
      if (section === 'models') {
        payload = {lead:{model:leadModel,reasoningEffort:leadReasoning},coder:{model:coderModel,reasoningEffort:coderReasoning}};
      } else if (section === 'budget') {
        payload = {ensemble:{budget:{maxUsd:Number(budget)}}};
      } else {
        const roles = rolesConfig.map(r => ({...r, name:r.id, tool:r.tool || engineToTool(r.cli)}));
        const members = roles.slice(0, poolState.count).map(({id,tool,model,prompt,reasoningEffort}) => ({id, role:id, tool, model, prompt,reasoningEffort}));
        payload = {roles, ensemble:{enabled:true, mode:ensembleMode, members}};
      }
      const result = await api('roles', {...payload,revision:savedRoles?.revision});
      setSavedRoles(result);
      restoreSettings(result);
      return true;
    } catch (error) { setNotice(error.message); return false; }
    finally { setSavingConfig(false); }
  }
  return {leadAccount,coderAccount,leadReasoning,setLeadReasoning,coderReasoning,setCoderReasoning,leadModelsList,coderModelsList,modelsLoading,modelsError,leadCli,setLeadCli,leadModel,setLeadModel,
    coderCli,setCoderCli,coderModel,setCoderModel,savingConfig,budget,setBudget,usageLoading,
    showUsageEmail,setShowUsageEmail,usageData,usageError,ensembleMode,setEnsembleMode,poolState,setPoolState,
    rolesConfig,setRolesConfig,savedRoles,restoreSettings,refreshSettings,fetchUsage,fetchModels,handleSaveConfig};
}

