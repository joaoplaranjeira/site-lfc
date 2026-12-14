// Reconstruction project data
const reconstructionData = {
  phases: [
    {
      year: 2025,
      icon: "fa-calendar-check",
      color: "emerald",
      tasks: [
        { name: "Reconstrução da cobertura", budget: 18000, progress: 100 },
        { name: "Intervenção no sistema de iluminária do recinto do pavilhão", budget: 1500, progress: 100 },
        { name: "Pintura interior do pavilhão", budget: 2500, progress: 100 }
      ]
    },
    {
      year: 2026,
      icon: "fa-wrench",
      color: "orange",
      tasks: [
        { name: "Reconstrução do museu", budget: 15000, progress: 100 },
        { name: "Salas técnicas, posto médico/fisioterapia, secretaria e sala das modalidades", budget: 10000, progress: 100 },
        { name: "Colocação de novo piso desportivo", budget: 26000, progress: 40, link: "documents/work-budgets/Orçt.13716 - Leça F. C..pdf" },
        { name: "Abertura de porta para acesso de pessoas", budget: 450, progress: 100 },
        { name: "Obras de renovação dos balneários", budget: 30000, progress: 80 },
        { name: "Pintura exterior do pavilhão", budget: 17180, progress: 0, link: "https://www.unigo.pt/results/9f9aed33-482d-4561-8ce6-f892b8f67199" },
        { name: "Troca caixilharia janelas", budget: 22100, progress: 0 },
        { name: "Troca material nas tabelas de proteção da quadra", budget: 54950.25, progress: 0 },
        { name: "Verificação e reparação de cobertura", budget: 3000, progress: 10 }
      ]
    },
    {
      year: 2027,
      icon: "fa-dumbbell",
      color: "gray",
      tasks: [
        { name: "Colocação de bancada", budget: 80000, progress: 0, link: "https://www.unigo.pt/results/1063e54a-2e19-49eb-b80c-b4ae9dbc1cfe" },
        { name: "Uniformização do piso fora da quadra", budget: 15670, progress: 0, link: "https://www.unigo.pt/results/9c8b30e0-1ca5-467a-80db-0f3378f7b392" },
        { name: "Construção de auditório", budget: 35000, progress: 0 }
      ]
    }
  ]
};

// Calculate phase progress
function calculatePhaseProgress(tasks) {
  if (!tasks || tasks.length === 0) return 0;
  const totalProgress = tasks.reduce((sum, task) => sum + task.progress, 0);
  return Math.round(totalProgress / tasks.length);
}

// Calculate total project progress
function calculateTotalProgress() {
  let totalTasks = 0;
  let totalProgress = 0;
  
  reconstructionData.phases.forEach(phase => {
    phase.tasks.forEach(task => {
      totalTasks++;
      totalProgress += task.progress;
    });
  });
  
  return Math.round(totalProgress / totalTasks);
}

// Calculate total budget for a phase
function calculatePhaseBudget(tasks) {
  return tasks.reduce((sum, task) => sum + task.budget, 0);
}

// Calculate total project budget
function calculateTotalBudget() {
  let total = 0;
  reconstructionData.phases.forEach(phase => {
    total += calculatePhaseBudget(phase.tasks);
  });
  return total;
}

// Calculate total spent based on task progress
function calculateTotalSpent() {
  let totalSpent = 0;
  reconstructionData.phases.forEach(phase => {
    phase.tasks.forEach(task => {
      totalSpent += (task.budget * task.progress) / 100;
    });
  });
  return Math.round(totalSpent);
}

// Format currency
function formatCurrency(amount) {
  return amount.toLocaleString('pt-PT');
}

// Get color classes based on progress
function getProgressColor(progress) {
  if (progress === 100) return 'emerald';
  if (progress > 0) return 'orange';
  return 'gray';
}

function getProgressFillClass(progress) {
  if (progress === 100) return 'bg-emerald-700';
  if (progress > 0) return 'bg-orange-600';
  return '';
}

// Render the reconstruction page
function renderReconstructionPage() {
  // Update total progress
  const totalProgress = calculateTotalProgress();
  document.getElementById('total-progress-bar').style.width = totalProgress + '%';
  document.getElementById('total-progress-text').textContent = totalProgress + '%';
  
  // Update total budget
  const totalBudget = calculateTotalBudget();
  document.getElementById('total-budget').textContent = formatCurrency(totalBudget) + '€*';
  
  // Update total spent
  const totalSpent = calculateTotalSpent();
  document.getElementById('total-spent').textContent = formatCurrency(totalSpent) + '€';
  
  // Render phases
  const phasesContainer = document.getElementById('phases-container');
  phasesContainer.innerHTML = '';
  
  reconstructionData.phases.forEach((phase, phaseIndex) => {
    const phaseProgress = calculatePhaseProgress(phase.tasks);
    const phaseBudget = calculatePhaseBudget(phase.tasks);
    const phaseBudgetColors = phase.color === 'orange'
      ? 'bg-orange-100 text-orange-700'
      : `bg-${phase.color}-700 text-white`;
    
    const phaseHTML = `
      <div class="mb-8">
        <div class="flex items-center gap-3 mb-4">
          <i class="fa-solid ${phase.icon} text-2xl text-${phase.color}-700"></i>
          <h3 class="text-2xl font-bold text-gray-900">Ano ${phase.year}</h3>
        </div>
        <div class="mb-4">
          <div class="flex justify-between items-center mb-2">
            <span class="font-semibold text-gray-700">Progresso da Fase</span>
            <span class="text-xl font-bold text-${phase.color}-700">${phaseProgress}%</span>
          </div>
          <div class="w-full bg-gray-200 rounded-full h-4 overflow-hidden mb-4">
            <div class="${getProgressFillClass(phaseProgress)} h-4 rounded-full transition-all" style="width: ${phaseProgress}%"></div>
          </div>
        </div>
        
        <div class="space-y-3">
          ${phase.tasks.map(task => {
            const progressColor = getProgressColor(task.progress);
            const bgColor = progressColor === 'emerald' ? 'emerald-50' : 
                           progressColor === 'orange' ? 'orange-50' : 'gray-50';
            
            return `
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-${bgColor} rounded-lg">
                <div class="flex-1 min-w-0">
                  <div class="font-semibold text-gray-900 break-words">${task.name}</div>
                  <div class="text-sm text-gray-600">
                    ${formatCurrency(task.budget)}€${task.link ? '*' : ''}
                    ${task.link ? `<a href="${task.link}" target="_blank" class="ml-2 text-emerald-700 hover:text-emerald-800 underline"><i class="fa-solid fa-external-link-alt"></i> Ver orçamento</a>` : ''}
                  </div>
                </div>
                <div class="flex items-center gap-3 flex-shrink-0">
                  <div class="w-24 bg-gray-200 rounded-full h-2">
                    <div class="${getProgressFillClass(task.progress)} h-2 rounded-full transition-all" style="width: ${task.progress}%"></div>
                  </div>
                  <span class="text-sm font-bold text-${progressColor}-700 w-12 text-right">${task.progress}%</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        
        <div class="mt-4 p-4 ${phaseBudgetColors} rounded-lg text-center">
          <span class="text-lg font-bold">Total do ano: ${formatCurrency(phaseBudget)}€*</span>
        </div>
      </div>
    `;
    
    phasesContainer.innerHTML += phaseHTML;
  });
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
  if (document.getElementById('phases-container')) {
    renderReconstructionPage();
  }
});
