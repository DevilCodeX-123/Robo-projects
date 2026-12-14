import { dataService } from '../services/dataService.js';

const PROJECT_STATUSES = ['PLANNING', 'IN_PROGRESS', 'TESTING', 'COMPLETED', 'ARCHIVED'];

export const getProjects = async (req, res) => {
  try {
    const projects = await dataService.getProjects();
    res.json({ success: true, count: projects.length, projects });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const createProject = async (req, res) => {
  try {
    const { title, description, teamMembers, category, targetCompletionDate, completionChecklist } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Project title is required' });
    }

    const newProject = await dataService.createProject({
      title,
      description: description || '',
      lead: req.user._id || req.user.id,
      leadName: req.user.fullName,
      teamMembers: teamMembers || [req.user.fullName],
      category: category || 'Robo War',
      status: 'IN_PROGRESS',
      allocatedComponents: [],
      startDate: new Date().toISOString(),
      targetCompletionDate: targetCompletionDate || new Date(Date.now() + 30 * 86400000).toISOString(),
      completionChecklist: completionChecklist || [
        { task: 'Chassis design & fabrication', completed: true },
        { task: 'Motor driver integration', completed: false },
        { task: 'Sensor testing & calibration', completed: false },
        { task: 'Autonomous navigation code', completed: false }
      ]
    });

    res.status(201).json({ success: true, project: newProject });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateProject = async (req, res) => {
  try {
    const { id } = req.params;
    const project = await dataService.getProjectById(id);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const userRole = String(req.user.role || '').toUpperCase();
    const isLead = String(project.lead) === String(req.user._id || req.user.id);
    if (!isLead && !['ADMIN', 'SENIOR'].includes(userRole)) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this project' });
    }

    const allowedFields = [
      'title', 'description', 'teamMembers', 'category',
      'status', 'targetCompletionDate', 'completionChecklist'
    ];
    const updateData = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updateData[key] = req.body[key];
      }
    }

    if (updateData.status !== undefined && !PROJECT_STATUSES.includes(updateData.status)) {
      return res.status(400).json({ success: false, message: 'Invalid project status' });
    }
    if (updateData.title !== undefined && !String(updateData.title).trim()) {
      return res.status(400).json({ success: false, message: 'Project title cannot be empty' });
    }

    const updated = await dataService.updateProject(id, updateData);
    res.json({ success: true, project: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
