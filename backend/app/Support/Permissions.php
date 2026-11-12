<?php

namespace App\Support;

/**
 * The permission catalogue and the five seeded roles (spec: Roles).
 * Roles are data and can be edited later; this is only the starting point.
 */
final class Permissions
{
    public const ALL = [
        'patients.view', 'patients.create', 'patients.update',
        'appointments.view', 'appointments.manage',
        'visits.view', 'visits.manage',
        'files.view', 'files.upload',
        'prescriptions.view', 'prescriptions.create',
        'catalog.manage',
        'treatment.view', 'treatment.manage', 'ortho.manage', 'procedures.manage',
        'billing.view', 'billing.collect', 'billing.discount', 'billing.override', 'billing.void',
        'installments.manage', 'labs.view', 'labs.manage', 'expenses.manage',
        'earnings.view', 'earnings.manage', 'earnings.own',
        'inventory.view', 'inventory.move', 'inventory.manage',
        'leads.view', 'leads.manage',
        'messages.view', 'messages.send', 'messages.templates', 'followups.view',
        'tasks.view', 'tasks.manage', 'hr.manage', 'directory.view', 'directory.manage',
        'users.manage', 'settings.manage', 'activity.view',
        'reports.view', 'reports.profit',
        'support.manage', 'system.view',
    ];

    /** @return array<string, list<string>> */
    public static function roles(): array
    {
        return [
            'owner' => self::ALL,
            'admin' => array_values(array_diff(self::ALL, ['reports.profit'])),
            'doctor' => [
                'patients.view', 'patients.update', 'appointments.view', 'visits.view', 'visits.manage',
                'files.view', 'files.upload', 'prescriptions.view', 'prescriptions.create', 'catalog.manage',
                'treatment.view', 'treatment.manage', 'ortho.manage', 'billing.view',
                'labs.view', 'earnings.own', 'inventory.view', 'tasks.view', 'directory.view',
            ],
            'reception' => [
                'patients.view', 'patients.create', 'patients.update', 'appointments.view', 'appointments.manage',
                'visits.view', 'visits.manage', 'files.view', 'files.upload', 'prescriptions.view',
                'leads.view', 'leads.manage',
                // Reception collects money and may approve a pay-before-service exception (spec).
                'treatment.view', 'billing.view', 'billing.collect', 'billing.override',
                // Spec: reception handles installments and labs for its branch.
                'installments.manage', 'labs.view', 'labs.manage', 'inventory.view',
                // Spec P6: reception follows up leaking cases and sees what was sent to patients.
                'messages.view', 'messages.send', 'followups.view',
                // Spec P7: reception keeps the supplier and technician directory.
                'tasks.view', 'directory.view', 'directory.manage',
            ],
            // Spec: the assistant pulls from and refills the stores.
            'assistant' => ['patients.view', 'visits.view', 'files.view', 'files.upload', 'treatment.view', 'inventory.view', 'inventory.move', 'tasks.view', 'directory.view'],
        ];
    }
}
